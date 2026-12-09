import {
  Editor,
  FuzzySuggestModal,
  Menu,
  normalizePath,
  Notice,
  Plugin,
  TFile,
} from "obsidian";
import { askClaude, extractJson } from "./claude";
import { ChatView, CHAT_VIEW_TYPE } from "./chatView";
import {
  ANALYZE_DATA_SYSTEM,
  EXPLAIN_CODE_SYSTEM,
  FLASHCARD_SYSTEM,
  SUMMARIZE_SYSTEM,
} from "./prompts";
import { ClaudeSettings, ClaudeSettingTab, DEFAULT_SETTINGS } from "./settings";

const SUMMARY_HEADER = "> [!summary] Claude summary";
const MAX_INPUT_CHARS = 20000;
const MAX_CSV_CHARS = 15000;

interface SummaryResult {
  summary: string;
  key_points: string[];
  tags: string[];
  related: string[];
}

export default class ClaudeAssistantPlugin extends Plugin {
  settings!: ClaudeSettings;
  private lastFile: TFile | null = null;

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new ClaudeSettingTab(this.app, this));

    this.registerView(CHAT_VIEW_TYPE, (leaf) => new ChatView(leaf, this));
    this.addRibbonIcon("message-square", "Open Claude chat", () => this.openChat());

    // Remember the last markdown note, so the chat panel knows which note is "current"
    // even when the panel itself has focus.
    this.lastFile = this.app.workspace.getActiveFile();
    this.registerEvent(
      this.app.workspace.on("file-open", (f) => {
        if (f && f.extension === "md") this.lastFile = f;
      })
    );

    this.addCommand({ id: "open-chat", name: "Open chat panel", callback: () => this.openChat() });

    this.addCommand({
      id: "summarize-and-tag",
      name: "Summarize, tag and link current note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) this.summarizeNote(file);
        return true;
      },
    });

    this.addCommand({
      id: "make-flashcards",
      name: "Make flashcards and quiz from current note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) this.makeFlashcards(file);
        return true;
      },
    });

    this.addCommand({
      id: "explain-code",
      name: "Explain selected code (SQL, Python, …)",
      editorCheckCallback: (checking, editor) => {
        if (!editor.getSelection().trim()) return false;
        if (!checking) this.insertBelowSelection(editor, EXPLAIN_CODE_SYSTEM, "Explaining code…", "Explanation");
        return true;
      },
    });

    this.addCommand({
      id: "analyze-selected-data",
      name: "Analyze selected data (CSV or table)",
      editorCheckCallback: (checking, editor) => {
        if (!editor.getSelection().trim()) return false;
        if (!checking) this.insertBelowSelection(editor, ANALYZE_DATA_SYSTEM, "Analyzing data…", "Data analysis");
        return true;
      },
    });

    this.addCommand({
      id: "analyze-csv-file",
      name: "Analyze a CSV file in the vault",
      callback: () => this.pickCsv(),
    });

    // Right-click menu on selected text.
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu: Menu, editor: Editor) => {
        if (!editor.getSelection().trim()) return;
        menu.addItem((i) =>
          i.setTitle("Claude: explain code").setIcon("code").onClick(() =>
            this.insertBelowSelection(editor, EXPLAIN_CODE_SYSTEM, "Explaining code…", "Explanation")
          )
        );
        menu.addItem((i) =>
          i.setTitle("Claude: analyze data").setIcon("table").onClick(() =>
            this.insertBelowSelection(editor, ANALYZE_DATA_SYSTEM, "Analyzing data…", "Data analysis")
          )
        );
      })
    );
  }

  onunload() {}

  lastMarkdownFile(): TFile | null {
    const active = this.app.workspace.getActiveFile();
    return active && active.extension === "md" ? active : this.lastFile;
  }

  async openChat() {
    const existing = this.app.workspace.getLeavesOfType(CHAT_VIEW_TYPE)[0];
    if (existing) {
      this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: CHAT_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  // ---------- Summarize & tag ----------

  private async summarizeNote(file: TFile) {
    const notice = new Notice("Claude is summarizing…", 0);
    try {
      const body = stripFrontmatter(await this.app.vault.read(file)).replace(summaryBlockRegex(), "");
      const otherNotes = this.app.vault
        .getMarkdownFiles()
        .filter((f) => f.path !== file.path)
        .map((f) => f.basename)
        .slice(0, 400);

      const reply = await askClaude(this.settings, SUMMARIZE_SYSTEM, [
        {
          role: "user",
          content: `Note title: ${file.basename}\n\nExisting notes in the vault:\n${otherNotes.join(", ")}\n\nNote content:\n${body.slice(0, MAX_INPUT_CHARS)}`,
        },
      ]);
      const result = extractJson<SummaryResult>(reply);
      const existingNames = new Set(otherNotes);
      const related = (result.related ?? []).filter((n) => existingNames.has(n));
      const tags = (result.tags ?? []).map((t) => t.replace(/^#/, "").trim().replace(/\s+/g, "-")).filter(Boolean);

      // 1) merge tags into frontmatter
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        const current: string[] = Array.isArray(fm.tags) ? fm.tags : fm.tags ? [String(fm.tags)] : [];
        fm.tags = Array.from(new Set([...current, ...tags]));
      });

      // 2) insert (or replace) the summary callout right after the frontmatter
      const lines = [
        SUMMARY_HEADER,
        `> ${result.summary}`,
        ">",
        ...(result.key_points ?? []).map((p) => `> - ${p}`),
      ];
      if (related.length) lines.push(">", `> **Related:** ${related.map((n) => `[[${n}]]`).join(", ")}`);
      const callout = lines.join("\n") + "\n\n";

      await this.app.vault.process(file, (content) => {
        const cleaned = content.replace(summaryBlockRegex(), "");
        const fmMatch = cleaned.match(/^---\n[\s\S]*?\n---\n/);
        const fmEnd = fmMatch ? fmMatch[0].length : 0;
        return cleaned.slice(0, fmEnd) + callout + cleaned.slice(fmEnd).replace(/^\n+/, "");
      });

      new Notice(`Added summary, ${tags.length} tags and ${related.length} links.`);
    } catch (err) {
      this.showError(err);
    } finally {
      notice.hide();
    }
  }

  // ---------- Study helper ----------

  private async makeFlashcards(file: TFile) {
    const notice = new Notice("Claude is making flashcards…", 0);
    try {
      const body = stripFrontmatter(await this.app.vault.read(file));
      const reply = await askClaude(
        this.settings,
        FLASHCARD_SYSTEM,
        [{ role: "user", content: `Notes titled "${file.basename}":\n\n${body.slice(0, MAX_INPUT_CHARS)}` }],
        Math.max(this.settings.maxTokens, 3000)
      );

      const folder = normalizePath(this.settings.flashcardFolder);
      if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      const path = await this.uniquePath(`${folder}/${file.basename} - Flashcards.md`);
      const content = `---\ntags: [flashcards]\nsource: "[[${file.basename}]]"\n---\n#flashcards\n\n${reply}\n`;
      const created = await this.app.vault.create(path, content);
      await this.app.workspace.getLeaf("tab").openFile(created);
      new Notice("Flashcards created.");
    } catch (err) {
      this.showError(err);
    } finally {
      notice.hide();
    }
  }

  // ---------- Data analytics ----------

  private async insertBelowSelection(editor: Editor, system: string, status: string, heading: string) {
    const selection = editor.getSelection();
    const end = editor.getCursor("to");
    const notice = new Notice(`Claude: ${status}`, 0);
    try {
      const reply = await askClaude(this.settings, system, [
        { role: "user", content: selection.slice(0, MAX_INPUT_CHARS) },
      ]);
      const quoted = reply.split("\n").map((l) => `> ${l}`).join("\n");
      editor.replaceRange(`\n\n> [!info]- Claude: ${heading}\n${quoted}\n`, { line: end.line, ch: editor.getLine(end.line).length });
    } catch (err) {
      this.showError(err);
    } finally {
      notice.hide();
    }
  }

  private pickCsv() {
    const csvs = this.app.vault.getFiles().filter((f) => f.extension === "csv" || f.extension === "tsv");
    if (!csvs.length) {
      new Notice("No .csv or .tsv files found in this vault.");
      return;
    }
    new FilePicker(this.app, csvs, (f) => this.analyzeCsv(f)).open();
  }

  private async analyzeCsv(file: TFile) {
    const notice = new Notice(`Claude is analyzing ${file.name}…`, 0);
    try {
      const raw = await this.app.vault.read(file);
      const rows = raw.split("\n").length;
      const truncated = raw.length > MAX_CSV_CHARS;
      const sample = raw.slice(0, MAX_CSV_CHARS);
      const reply = await askClaude(
        this.settings,
        ANALYZE_DATA_SYSTEM,
        [{
          role: "user",
          content: `File: ${file.name} (${rows} lines${truncated ? ", only the first part is included below — say stats are based on a sample" : ""})\n\n${sample}`,
        }],
        Math.max(this.settings.maxTokens, 3000)
      );
      const folder = file.parent?.path && file.parent.path !== "/" ? file.parent.path + "/" : "";
      const path = await this.uniquePath(normalizePath(`${folder}${file.basename} - Analysis.md`));
      const created = await this.app.vault.create(
        path,
        `---\ntags: [data-analysis]\nsource: "${file.path}"\n---\n# Analysis of ${file.name}\n\n${reply}\n`
      );
      await this.app.workspace.getLeaf("tab").openFile(created);
    } catch (err) {
      this.showError(err);
    } finally {
      notice.hide();
    }
  }

  // ---------- helpers ----------

  private async uniquePath(path: string): Promise<string> {
    if (!this.app.vault.getAbstractFileByPath(path)) return path;
    const base = path.replace(/\.md$/, "");
    let i = 2;
    while (this.app.vault.getAbstractFileByPath(`${base} ${i}.md`)) i++;
    return `${base} ${i}.md`;
  }

  private showError(err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Claude Assistant]", err);
    new Notice(msg, 8000);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

class FilePicker extends FuzzySuggestModal<TFile> {
  constructor(app: import("obsidian").App, private files: TFile[], private onPick: (f: TFile) => void) {
    super(app);
    this.setPlaceholder("Pick a CSV file to analyze");
  }
  getItems() { return this.files; }
  getItemText(f: TFile) { return f.path; }
  onChooseItem(f: TFile) { this.onPick(f); }
}

function stripFrontmatter(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n/, "");
}

// Matches a previously inserted summary callout (header line + following "> " lines).
function summaryBlockRegex(): RegExp {
  return /^> \[!summary\] Claude summary\n(?:>.*\n?)*\n*/m;
}

