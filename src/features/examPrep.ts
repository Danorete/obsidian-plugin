import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM } from "../llm";
import { EXAM_PREP_SYSTEM } from "../prompts";
import { buildStudyInput, examNoteMarkdown, linkTarget, StudySource } from "../lib/examPrep";
import { splitFrontmatter } from "../lib/sections";
import { toIso, parseDate, todayIso } from "../lib/dates";
import { notesOfType, TypedNote } from "../vaultData";

const BUDGET = 60000;
const SKIP_TYPES = new Set(["exam-prep", "application", "story", "project"]);

/** #12 — Build a study guide for a class from its lectures and notes. */
export function registerExamPrep(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "exam-prep-pack",
    name: "AI: Exam prep pack for a class",
    callback: () => {
      const classes = notesOfType(plugin.app, "class");
      if (!classes.length) return new Notice("No notes with `type: class` found.");
      const active = plugin.app.workspace.getActiveFile();
      const current = classes.find((c) => c.file === active);
      if (current) return new ExamOptions(plugin.app, plugin, current).open();
      new ClassPicker(plugin.app, classes, (c) => new ExamOptions(plugin.app, plugin, c).open()).open();
    },
  });
}

/** Class note + other notes in its folder + notes whose `class` property links to it. */
export function classSources(plugin: ClaudeObsidianPlugin, cls: TypedNote): TFile[] {
  const name = cls.file.basename.toLowerCase();
  const folder = cls.file.parent?.path ?? "";
  const keepFolder = folder && folder !== "/" && !/templates/i.test(folder);
  const out = new Set<TFile>([cls.file]);
  for (const file of plugin.app.vault.getMarkdownFiles()) {
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    if (SKIP_TYPES.has(String(fm.type ?? "").toLowerCase())) continue;
    if (/templates\//i.test(file.path)) continue;
    if (linkTarget(fm.class) === name || (keepFolder && file.path.startsWith(folder + "/"))) out.add(file);
  }
  return [...out];
}

class ClassPicker extends FuzzySuggestModal<TypedNote> {
  constructor(app: App, private classes: TypedNote[], private onPick: (c: TypedNote) => void) {
    super(app);
    this.setPlaceholder("Which class?");
  }
  getItems() {
    const rank = (c: TypedNote) => (String(c.fm.status).toLowerCase() === "active" ? 0 : 1);
    return [...this.classes].filter((c) => !/templates\//i.test(c.file.path)).sort((a, b) => rank(a) - rank(b) || a.file.basename.localeCompare(b.file.basename));
  }
  getItemText(c: TypedNote) {
    return `${c.file.basename}${c.fm.term ? ` · ${c.fm.term}` : ""}${String(c.fm.status).toLowerCase() === "active" ? " · active" : ""}`;
  }
  onChooseItem(c: TypedNote) {
    this.onPick(c);
  }
}

class ExamOptions extends Modal {
  private focus = "";
  constructor(app: App, private plugin: ClaudeObsidianPlugin, private cls: TypedNote) {
    super(app);
  }
  onOpen() {
    const files = classSources(this.plugin, this.cls);
    this.titleEl.setText(`Exam prep: ${this.cls.file.basename}`);
    this.contentEl.createEl("p", { text: `Uses ${files.length} note${files.length === 1 ? "" : "s"}: ${files.map((f) => f.basename).join(", ")}` });
    new Setting(this.contentEl)
      .setName("What does the exam cover? (optional)")
      .setDesc("e.g. 'Midterm: chapters 1-5, normalization and ER diagrams'")
      .addTextArea((t) => t.onChange((v) => (this.focus = v)));
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText("Build study guide")
        .setCta()
        .onClick(() => {
          this.close();
          build(this.plugin, this.cls, files, this.focus);
        })
    );
  }
  onClose() {
    this.contentEl.empty();
  }
}

async function build(plugin: ClaudeObsidianPlugin, cls: TypedNote, files: TFile[], focus: string) {
  const notice = new Notice("Building study guide…", 0);
  try {
    const sources: StudySource[] = [];
    for (const f of files) {
      const { body } = splitFrontmatter(await plugin.app.vault.cachedRead(f));
      if (!body.trim()) continue;
      const fm = plugin.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
      const d = parseDate(fm.date ?? fm.created);
      sources.push({ title: f.basename, path: f.path, date: d ? toIso(d) : undefined, text: body });
    }
    if (!sources.length) throw new Error("This class has no notes with text yet.");
    const { text, truncated } = buildStudyInput(sources, BUDGET);
    const ask = `Class: ${cls.file.basename}${cls.fm.course ? ` (${cls.fm.course})` : ""}\n${focus.trim() ? `The exam covers: ${focus.trim()}\n` : ""}\nNOTES:\n${text}`;
    const guide = await askLLM(plugin.settings, EXAM_PREP_SYSTEM, [{ role: "user", content: ask }], { maxTokens: 8000 });
    const folder = cls.file.parent?.path && cls.file.parent.path !== "/" ? cls.file.parent.path + "/" : "";
    const path = plugin.uniquePath(`${folder}Exam Prep - ${cls.file.basename} ${todayIso()}.md`);
    const file = await plugin.app.vault.create(path, examNoteMarkdown(cls.file.basename, guide, sources, todayIso(), truncated));
    await plugin.app.workspace.getLeaf("tab").openFile(file);
    new Notice("Study guide ready.");
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}
