import { App, Editor, Notice, SuggestModal, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, extractJson } from "../llm";
import { RESUME_BULLETS_SYSTEM } from "../prompts";
import { addToBank, BANK_HEADER, BankBullet, normalizeBullets, parseBank } from "../lib/bullets";
import { splitFrontmatter } from "../lib/sections";
import { todayIso } from "../lib/dates";

/** #15 — Resume bullets from project notes, kept in one bank note, insertable anywhere. */
export function registerBulletBank(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "resume-bullets-from-project",
    name: "AI: Resume bullets from this project",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || String(plugin.app.metadataCache.getFileCache(file)?.frontmatter?.type ?? "").toLowerCase() !== "project") return false;
      if (!checking) generate(plugin, file);
      return true;
    },
  });
  plugin.addCommand({
    id: "insert-resume-bullet",
    name: "Insert resume bullet from bank",
    editorCallback: async (editor) => {
      const bank = bankFile(plugin);
      if (!bank) return new Notice("No bullet bank yet. Run 'AI: Resume bullets from this project' on a project note first.");
      const bullets = parseBank(await plugin.app.vault.read(bank));
      if (!bullets.length) return new Notice("The bullet bank is empty.");
      new BulletPicker(plugin.app, bullets, editor).open();
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Resume bullet bank");
    tab.text("Bank note", "Where generated resume bullets are collected.", "bulletBankPath");
  });
}

function bankPath(plugin: ClaudeObsidianPlugin) {
  return plugin.settings.bulletBankPath || "Resume Bullet Bank.md";
}

function bankFile(plugin: ClaudeObsidianPlugin): TFile | null {
  const f = plugin.app.vault.getAbstractFileByPath(bankPath(plugin));
  return f instanceof TFile ? f : null;
}

async function generate(plugin: ClaudeObsidianPlugin, file: TFile) {
  const notice = new Notice("Writing resume bullets…", 0);
  try {
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const { body } = splitFrontmatter(await plugin.app.vault.read(file));
    const context = [`Project: ${file.basename}`, fm.area && `Area: ${fm.area}`, fm.repo && `Repo: ${fm.repo}`, fm.status && `Status: ${fm.status}`, "", body.slice(0, 15000)]
      .filter((x) => x !== undefined && x !== false)
      .join("\n");
    const reply = await askLLM(plugin.settings, RESUME_BULLETS_SYSTEM, [{ role: "user", content: context }], { json: true, maxTokens: 800 });
    const bullets = normalizeBullets(extractJson<{ bullets: unknown }>(reply).bullets);
    if (!bullets.length) throw new Error("The AI didn't return any bullets.");

    let bank = bankFile(plugin);
    if (!bank) bank = await plugin.writeNote(bankPath(plugin), BANK_HEADER, false);
    let added = 0;
    await plugin.app.vault.process(bank, (content) => {
      const r = addToBank(content, file.basename, bullets, todayIso());
      added = r.added;
      return r.content;
    });
    await plugin.app.workspace.getLeaf("tab").openFile(bank);
    new Notice(added ? `Added ${added} bullet${added === 1 ? "" : "s"} for ${file.basename}.` : "Those bullets were already in the bank.");
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}

class BulletPicker extends SuggestModal<BankBullet> {
  constructor(app: App, private bullets: BankBullet[], private editor: Editor) {
    super(app);
    this.setPlaceholder("Search bullets by project, tool or verb…");
  }
  getSuggestions(query: string) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.bullets.filter((b) => words.every((w) => `${b.project} ${b.text}`.toLowerCase().includes(w)));
  }
  renderSuggestion(b: BankBullet, el: HTMLElement) {
    el.createDiv({ text: b.text });
    el.createEl("small", { text: b.project, cls: "co-muted" });
  }
  onChooseSuggestion(b: BankBullet) {
    const line = this.editor.getLine(this.editor.getCursor().line);
    // On a bare "- " line just add the text; on an empty line add a list item; otherwise start a new line.
    const text = /^\s*[-*]\s*$/.test(line) ? b.text : line.trim() ? `\n- ${b.text}` : `- ${b.text}`;
    this.editor.replaceSelection(text);
  }
}
