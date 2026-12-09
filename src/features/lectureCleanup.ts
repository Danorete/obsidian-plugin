import { App, MarkdownRenderer, Modal, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM } from "../llm";
import { LECTURE_CLEANUP_SYSTEM } from "../prompts";
import { alreadyCleaned, chunkText, cleanModelOutput, composeCleaned, droppedWords, wordRetention } from "../lib/cleanup";
import { splitFrontmatter } from "../lib/sections";

const CHUNK_CHARS = 12000;

/** #10 — AI cleanup of a raw lecture note, with a before/after preview and a content-loss check. */
export function registerLectureCleanup(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "clean-up-lecture-note",
    name: "AI: Clean up lecture note (with preview)",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") return false;
      if (!checking) run(plugin, file);
      return true;
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Lecture cleanup");
    tab.toggle("Keep original text", "After cleanup, keep the raw text in a folded '## Original notes' callout at the bottom.", "cleanupKeepRaw");
    tab.number("Warn below retention %", "Warn if fewer than this % of the original's words survive cleanup.", "cleanupMinRetention");
  });
}

async function run(plugin: ClaudeObsidianPlugin, file: TFile) {
  const content = await plugin.app.vault.read(file);
  const { frontmatter, body } = splitFrontmatter(content);
  if (!body.trim()) return new Notice("This note has no text to clean up.");
  if (alreadyCleaned(body)) return new Notice("This note was already cleaned up (it has the 'Raw text' callout).");

  const chunks = chunkText(body, CHUNK_CHARS);
  const notice = new Notice(`Cleaning up${chunks.length > 1 ? ` (${chunks.length} parts)` : ""}…`, 0);
  try {
    const parts: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      if (chunks.length > 1) notice.setMessage(`Cleaning up part ${i + 1} of ${chunks.length}…`);
      const header = chunks.length > 1 ? `Part ${i + 1} of ${chunks.length}.\n\n` : "";
      const reply = await askLLM(plugin.settings, LECTURE_CLEANUP_SYSTEM, [{ role: "user", content: `${header}Note title: ${file.basename}\n\n${chunks[i]}` }], {
        maxTokens: 8000,
      });
      parts.push(cleanModelOutput(reply));
    }
    notice.hide();
    new CleanupPreview(plugin.app, plugin, file, frontmatter, body, parts.join("\n\n")).open();
  } catch (e) {
    notice.hide();
    plugin.showError(e);
  }
}

class CleanupPreview extends Modal {
  constructor(
    app: App,
    private plugin: ClaudeObsidianPlugin,
    private file: TFile,
    private frontmatter: string,
    private raw: string,
    private cleaned: string
  ) {
    super(app);
  }

  async onOpen() {
    const { contentEl, modalEl } = this;
    modalEl.addClass("co-wide-modal");
    this.titleEl.setText(`Clean up: ${this.file.basename}`);

    const retention = wordRetention(this.raw, this.cleaned);
    const pct = Math.round(retention * 100);
    const min = this.plugin.settings.cleanupMinRetention || 85;
    const stat = contentEl.createDiv({ cls: "co-cleanup-stat" });
    stat.createSpan({ text: `${pct}% of the original's words kept`, cls: pct < min ? "co-warn" : "co-ok" });
    if (pct < min) {
      const missing = droppedWords(this.raw, this.cleaned);
      stat.createDiv({ text: `⚠️ Below ${min}% — the AI may have dropped content. Missing words include: ${missing.join(", ")}` });
    }

    const cols = contentEl.createDiv({ cls: "co-compare" });
    const before = cols.createDiv();
    before.createEl("h4", { text: "Before" });
    before.createEl("pre", { text: this.raw.trim(), cls: "co-compare-pane" });
    const after = cols.createDiv();
    after.createEl("h4", { text: "After" });
    const rendered = after.createDiv({ cls: "co-compare-pane markdown-rendered" });
    await MarkdownRenderer.render(this.app, this.cleaned, rendered, this.file.path, this.plugin);

    new Setting(contentEl)
      .addButton((b) =>
        b
          .setButtonText("Replace note")
          .setCta()
          .onClick(() => this.apply(false))
      )
      .addButton((b) => b.setButtonText("Save as new note").onClick(() => this.apply(true)))
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));
  }

  private async apply(asCopy: boolean) {
    try {
      if (asCopy) {
        const path = this.plugin.uniquePath(this.file.path.replace(/\.md$/, " (clean).md"));
        const file = await this.app.vault.create(path, composeCleaned(this.frontmatter, this.cleaned, "", false));
        await this.app.workspace.getLeaf("tab").openFile(file);
      } else {
        // Re-read so edits made while the preview was open aren't silently lost.
        const now = splitFrontmatter(await this.app.vault.read(this.file));
        if (now.body !== this.raw) throw new Error("The note changed while the preview was open. Run the command again.");
        await this.app.vault.modify(this.file, composeCleaned(now.frontmatter, this.cleaned, this.raw, this.plugin.settings.cleanupKeepRaw));
      }
      new Notice(asCopy ? "Saved cleaned copy." : "Lecture note cleaned up.");
      this.close();
    } catch (e) {
      this.plugin.showError(e);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
