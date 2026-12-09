import { Editor, FuzzySuggestModal, getAllTags, Menu, normalizePath, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, extractJson } from "../llm";
import { writeInlineFlashcards } from "./flashcards";
import { ANALYZE_DATA_SYSTEM, EXPLAIN_CODE_SYSTEM, FLASHCARD_SYSTEM, SUMMARIZE_SYSTEM } from "../prompts";

const SUMMARY_HEADER = "> [!summary] AI summary";
const MAX_INPUT_CHARS = 20000;
const MAX_CSV_CHARS = 15000;

interface SummaryResult {
  summary: string;
  key_points?: string[];
  tags?: string[];
  related?: string[];
}

export function registerAiFeatures(plugin: ClaudeObsidianPlugin) {
  const { app } = plugin;
  const activeMd = () => {
    const f = app.workspace.getActiveFile();
    return f && f.extension === "md" ? f : null;
  };

  plugin.addCommand({
    id: "summarize-and-tag",
    name: "AI: Summarize, tag and link current note",
    checkCallback: (checking) => {
      const file = activeMd();
      if (!file) return false;
      if (!checking) summarizeNote(plugin, file);
      return true;
    },
  });

  plugin.addCommand({
    id: "make-flashcards",
    name: "AI: Make flashcards and quiz from current note",
    checkCallback: (checking) => {
      const file = activeMd();
      if (!file) return false;
      if (!checking) makeFlashcards(plugin, file);
      return true;
    },
  });

  plugin.addCommand({
    id: "explain-code",
    name: "AI: Explain selected code (SQL, Python, …)",
    editorCheckCallback: (checking, editor) => {
      if (!editor.getSelection().trim()) return false;
      if (!checking) insertBelowSelection(plugin, editor, EXPLAIN_CODE_SYSTEM, "Explanation");
      return true;
    },
  });

  plugin.addCommand({
    id: "analyze-selected-data",
    name: "AI: Analyze selected data (CSV or table)",
    editorCheckCallback: (checking, editor) => {
      if (!editor.getSelection().trim()) return false;
      if (!checking) insertBelowSelection(plugin, editor, ANALYZE_DATA_SYSTEM, "Data analysis");
      return true;
    },
  });

  plugin.addCommand({
    id: "analyze-csv-file",
    name: "AI: Analyze a CSV file in the vault",
    callback: () => {
      const csvs = app.vault.getFiles().filter((f) => f.extension === "csv" || f.extension === "tsv");
      if (!csvs.length) return new Notice("No .csv or .tsv files found in this vault.");
      new FilePicker(plugin, csvs, (f) => analyzeCsv(plugin, f)).open();
    },
  });

  plugin.registerEvent(
    app.workspace.on("editor-menu", (menu: Menu, editor: Editor) => {
      if (!editor.getSelection().trim()) return;
      menu.addItem((i) =>
        i.setTitle("AI: explain code").setIcon("code").onClick(() =>
          insertBelowSelection(plugin, editor, EXPLAIN_CODE_SYSTEM, "Explanation")
        )
      );
      menu.addItem((i) =>
        i.setTitle("AI: analyze data").setIcon("table").onClick(() =>
          insertBelowSelection(plugin, editor, ANALYZE_DATA_SYSTEM, "Data analysis")
        )
      );
    })
  );
}

/** All tags used in the vault (without "#"), most used first. */
function vaultTags(plugin: ClaudeObsidianPlugin): string[] {
  const counts = new Map<string, number>();
  for (const f of plugin.app.vault.getMarkdownFiles()) {
    const cache = plugin.app.metadataCache.getFileCache(f);
    for (const t of (cache && getAllTags(cache)) ?? []) {
      const tag = t.replace(/^#/, "");
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

async function summarizeNote(plugin: ClaudeObsidianPlugin, file: TFile) {
  const { app, settings } = plugin;
  const notice = new Notice("AI is summarizing…", 0);
  try {
    const body = stripFrontmatter(await app.vault.read(file)).replace(summaryBlockRegex(), "");
    const otherNotes = app.vault.getMarkdownFiles().filter((f) => f.path !== file.path).map((f) => f.basename).slice(0, 400);
    const tags = vaultTags(plugin).slice(0, 300);

    const reply = await askLLM(
      settings,
      SUMMARIZE_SYSTEM.replace("{MAX_TAGS}", String(settings.maxTags)),
      [{
        role: "user",
        content:
          `Note title: ${file.basename}\n\n` +
          `Existing vault tags:\n${tags.join(", ") || "(none yet)"}\n\n` +
          `Existing notes in the vault:\n${otherNotes.join(", ")}\n\n` +
          `Note content:\n${body.slice(0, MAX_INPUT_CHARS)}`,
      }],
      { json: true }
    );
    const result = extractJson<SummaryResult>(reply);
    const existingNames = new Set(otherNotes);
    const related = (result.related ?? []).filter((n) => existingNames.has(n));
    const newTags = (result.tags ?? [])
      .map((t) => String(t).replace(/^#/, "").trim().replace(/\s+/g, "-"))
      .filter(Boolean)
      .slice(0, settings.maxTags);

    await app.fileManager.processFrontMatter(file, (fm) => {
      const current: string[] = Array.isArray(fm.tags) ? fm.tags : fm.tags ? [String(fm.tags)] : [];
      fm.tags = Array.from(new Set([...current, ...newTags]));
    });

    const lines = [SUMMARY_HEADER, `> ${result.summary}`];
    if (result.key_points?.length) lines.push(">", ...result.key_points.map((p) => `> - ${p}`));
    if (related.length) lines.push(">", `> **Related:** ${related.map((n) => `[[${n}]]`).join(", ")}`);
    const callout = lines.join("\n") + "\n\n";

    await app.vault.process(file, (content) => {
      const cleaned = content.replace(summaryBlockRegex(), "");
      const fmMatch = cleaned.match(/^---\n[\s\S]*?\n---\n/);
      const fmEnd = fmMatch ? fmMatch[0].length : 0;
      return cleaned.slice(0, fmEnd) + callout + cleaned.slice(fmEnd).replace(/^\n+/, "");
    });

    const reused = newTags.filter((t) => tags.includes(t)).length;
    new Notice(`Added summary, ${newTags.length} tags (${reused} existing) and ${related.length} links.`);
  } catch (err) {
    plugin.showError(err);
  } finally {
    notice.hide();
  }
}

async function makeFlashcards(plugin: ClaudeObsidianPlugin, file: TFile) {
  const { app, settings } = plugin;
  const notice = new Notice("AI is making flashcards…", 0);
  try {
    const body = stripFrontmatter(await app.vault.read(file));
    const reply = await askLLM(
      settings,
      FLASHCARD_SYSTEM,
      [{ role: "user", content: `Notes titled "${file.basename}":\n\n${body.slice(0, MAX_INPUT_CHARS)}` }],
      { maxTokens: Math.max(settings.maxTokens, 3000) }
    );
    if (settings.flashcardMode === "inline") {
      await writeInlineFlashcards(plugin, file, reply);
      new Notice("Flashcards added to this note.");
      return;
    }
    const folder = normalizePath(settings.flashcardFolder);
    await plugin.ensureFolder(folder);
    const path = plugin.uniquePath(`${folder}/${file.basename} - Flashcards.md`);
    const created = await app.vault.create(
      path,
      `---\ntags: [flashcards]\nsource: "[[${file.basename}]]"\n---\n#flashcards\n\n${reply}\n`
    );
    await app.workspace.getLeaf("tab").openFile(created);
    new Notice("Flashcards created.");
  } catch (err) {
    plugin.showError(err);
  } finally {
    notice.hide();
  }
}

async function insertBelowSelection(plugin: ClaudeObsidianPlugin, editor: Editor, system: string, heading: string) {
  const selection = editor.getSelection();
  const end = editor.getCursor("to");
  const notice = new Notice(`AI: working on ${heading.toLowerCase()}…`, 0);
  try {
    const reply = await askLLM(plugin.settings, system, [{ role: "user", content: selection.slice(0, MAX_INPUT_CHARS) }]);
    const quoted = reply.split("\n").map((l) => `> ${l}`).join("\n");
    editor.replaceRange(`\n\n> [!info]- AI: ${heading}\n${quoted}\n`, { line: end.line, ch: editor.getLine(end.line).length });
  } catch (err) {
    plugin.showError(err);
  } finally {
    notice.hide();
  }
}

async function analyzeCsv(plugin: ClaudeObsidianPlugin, file: TFile) {
  const { app, settings } = plugin;
  const notice = new Notice(`AI is analyzing ${file.name}…`, 0);
  try {
    const raw = await app.vault.read(file);
    const rows = raw.split("\n").length;
    const truncated = raw.length > MAX_CSV_CHARS;
    const reply = await askLLM(
      settings,
      ANALYZE_DATA_SYSTEM,
      [{
        role: "user",
        content: `File: ${file.name} (${rows} lines${truncated ? ", only the first part is included below — say stats are based on a sample" : ""})\n\n${raw.slice(0, MAX_CSV_CHARS)}`,
      }],
      { maxTokens: Math.max(settings.maxTokens, 3000) }
    );
    const folder = file.parent && file.parent.path !== "/" ? file.parent.path + "/" : "";
    const path = plugin.uniquePath(normalizePath(`${folder}${file.basename} - Analysis.md`));
    const created = await app.vault.create(
      path,
      `---\ntags: [data-analysis]\nsource: "${file.path}"\n---\n# Analysis of ${file.name}\n\n${reply}\n`
    );
    await app.workspace.getLeaf("tab").openFile(created);
  } catch (err) {
    plugin.showError(err);
  } finally {
    notice.hide();
  }
}

class FilePicker extends FuzzySuggestModal<TFile> {
  constructor(plugin: ClaudeObsidianPlugin, private files: TFile[], private onPick: (f: TFile) => void) {
    super(plugin.app);
    this.setPlaceholder("Pick a CSV file to analyze");
  }
  getItems() { return this.files; }
  getItemText(f: TFile) { return f.path; }
  onChooseItem(f: TFile) { this.onPick(f); }
}

function stripFrontmatter(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n/, "");
}

// Matches a previously inserted summary callout (new "AI summary" or old "Claude summary" header).
function summaryBlockRegex(): RegExp {
  return /^> \[!summary\] (?:AI|Claude) summary\n(?:>.*\n?)*\n*/m;
}
