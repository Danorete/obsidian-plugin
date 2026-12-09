import { App, Modal, normalizePath, Notice, TFile, TFolder } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, extractJson } from "../llm";
import { INBOX_SORT_SYSTEM } from "../prompts";
import { destination, folderCandidates, InboxSuggestion, normalizeSuggestion, typeSchemas } from "../lib/inbox";
import { splitFrontmatter } from "../lib/sections";

const MAX_NOTES = 15;
const PREVIEW_CHARS = 1500;

/** #18 — AI suggests a folder, type and properties for each inbox note; you accept or skip each. */
export function registerInboxSorter(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({ id: "sort-inbox", name: "AI: Sort inbox", callback: () => sortInbox(plugin) });
  plugin.settingSections.push((tab) => {
    tab.heading("Inbox sorter");
    tab.text("Inbox folder", "Folder 'AI: Sort inbox' looks at.", "inboxFolder");
    tab.text("Leave alone", "Comma-separated note names to never move (e.g. logs).", "inboxIgnore");
  });
}

function inboxNotes(plugin: ClaudeObsidianPlugin): TFile[] {
  const inbox = normalizePath(plugin.settings.inboxFolder || "00 Inbox");
  const ignore = new Set(plugin.settings.inboxIgnore.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  return plugin.app.vault
    .getMarkdownFiles()
    .filter((f) => f.parent?.path === inbox && !ignore.has(f.basename.toLowerCase()))
    .filter((f) => String(plugin.app.metadataCache.getFileCache(f)?.frontmatter?.type ?? "").toLowerCase() !== "log")
    .sort((a, b) => b.stat.mtime - a.stat.mtime);
}

async function sortInbox(plugin: ClaudeObsidianPlugin) {
  const { app } = plugin;
  const files = inboxNotes(plugin).slice(0, MAX_NOTES);
  if (!files.length) return new Notice("Inbox is empty (or only has logs). 🎉");
  const notice = new Notice(`Sorting ${files.length} inbox note${files.length === 1 ? "" : "s"}…`, 0);
  try {
    const inbox = normalizePath(plugin.settings.inboxFolder || "00 Inbox");
    const allFolders = app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder).map((f) => f.path);
    const folders = folderCandidates(allFolders, inbox);
    const schemas = typeSchemas(app.vault.getMarkdownFiles().map((f) => ({ ...(app.metadataCache.getFileCache(f)?.frontmatter ?? {}) })));
    const types = Object.keys(schemas);

    const notes = await Promise.all(
      files.map(async (f, i) => {
        const { body } = splitFrontmatter(await app.vault.cachedRead(f));
        const fm = { ...(app.metadataCache.getFileCache(f)?.frontmatter ?? {}) };
        delete (fm as any).position;
        return `### id ${i}: ${f.basename}\nproperties: ${JSON.stringify(fm)}\n${body.slice(0, PREVIEW_CHARS)}`;
      })
    );
    const prompt = [
      `FOLDERS:\n${folders.join("\n")}`,
      `TYPES (with usual properties):\n${Object.entries(schemas).map(([t, k]) => `${t}: ${k.join(", ")}`).join("\n")}`,
      `NOTES:\n${notes.join("\n\n")}`,
    ].join("\n\n");
    const reply = await askLLM(plugin.settings, INBOX_SORT_SYSTEM, [{ role: "user", content: prompt }], { json: true, maxTokens: 3000 });
    const parsed = extractJson<{ notes: any[] }>(reply).notes ?? [];
    const suggestions = parsed
      .filter((n) => Number.isInteger(n?.id) && files[n.id])
      .map((n) => normalizeSuggestion(n, files[n.id].path, folders, types));
    if (!suggestions.length) throw new Error("The AI didn't return any suggestions.");
    notice.hide();
    new InboxModal(app, plugin, suggestions, folders).open();
  } catch (e) {
    notice.hide();
    plugin.showError(e);
  }
}

class InboxModal extends Modal {
  constructor(app: App, private plugin: ClaudeObsidianPlugin, private items: InboxSuggestion[], private folders: string[]) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("co-wide-modal");
    this.titleEl.setText("Sort inbox");
    this.render();
  }

  private render() {
    const el = this.contentEl;
    el.empty();
    if (!this.items.length) {
      el.createEl("p", { text: "All done." });
      el.createEl("button", { text: "Close", cls: "mod-cta" }).onclick = () => this.close();
      return;
    }
    const all = el.createEl("button", { text: `Accept all ${this.items.length}`, cls: "mod-cta co-inbox-all" });
    all.onclick = async () => {
      for (const s of [...this.items]) await this.accept(s, false);
      this.render();
    };
    for (const s of this.items) {
      const card = el.createDiv({ cls: "co-inbox-card" });
      const name = s.path.split("/").pop()!.replace(/\.md$/, "");
      const title = card.createEl("a", { text: name, cls: "internal-link co-inbox-name" });
      title.onclick = () => this.app.workspace.openLinkText(s.path, "", "tab");
      if (s.reason) card.createDiv({ text: s.reason, cls: "co-muted" });

      const row = card.createDiv({ cls: "co-inbox-row" });
      row.createSpan({ text: "Move to " });
      const select = row.createEl("select", { cls: "dropdown" });
      select.createEl("option", { text: "(keep in inbox)", value: "" });
      for (const f of this.folders) select.createEl("option", { text: f, value: f });
      select.value = s.folder ?? "";
      select.onchange = () => (s.folder = select.value || null);
      if (s.type) row.createSpan({ text: ` · type: ${s.type}` });

      const props = Object.entries(s.properties);
      if (props.length) card.createDiv({ cls: "co-inbox-props", text: props.map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ") });

      const buttons = card.createDiv({ cls: "co-inbox-buttons" });
      buttons.createEl("button", { text: "Accept", cls: "mod-cta" }).onclick = () => this.accept(s, true);
      buttons.createEl("button", { text: "Skip" }).onclick = () => {
        this.items = this.items.filter((x) => x !== s);
        this.render();
      };
    }
  }

  /** Adds missing properties (never overwrites), sets type if the note has none, then moves it. */
  private async accept(s: InboxSuggestion, rerender: boolean) {
    try {
      const file = this.app.vault.getAbstractFileByPath(s.path);
      if (!(file instanceof TFile)) throw new Error(`${s.path} no longer exists.`);
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        if (s.type && !fm.type) fm.type = s.type;
        for (const [k, v] of Object.entries(s.properties)) if (fm[k] === undefined || fm[k] === null || fm[k] === "") fm[k] = v;
      });
      if (s.folder) {
        const to = destination(s.folder, file.basename, (p) => !!this.app.vault.getAbstractFileByPath(p));
        await this.app.fileManager.renameFile(file, to); // updates links to the note
      }
      this.items = this.items.filter((x) => x !== s);
    } catch (e) {
      this.plugin.showError(e);
    }
    if (rerender) this.render();
  }

  onClose() {
    this.contentEl.empty();
  }
}
