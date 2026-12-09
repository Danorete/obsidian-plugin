import { App, Modal, normalizePath, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, extractJson } from "../llm";
import { JOB_POSTING_SYSTEM } from "../prompts";
import { buildApplicationNote, fitSection, normalizePosting, PostingResult } from "../lib/jobPosting";
import { findDuplicatesOf } from "../lib/duplicates";
import { replaceSection, sectionText } from "../lib/sections";
import { todayIso } from "../lib/dates";
import { notesOfType } from "../vaultData";

const MAX_POSTING = 15000;

/** Skill note names and the competency vocabulary used by STAR stories. */
export function vaultVocabulary(plugin: ClaudeObsidianPlugin): { skills: string[]; competencies: string[] } {
  const skills = notesOfType(plugin.app, "skill").map((n) => n.file.basename);
  const comps = new Set<string>();
  for (const n of notesOfType(plugin.app, "story")) {
    const c = n.fm.competencies;
    (Array.isArray(c) ? c : [c]).filter(Boolean).forEach((x: unknown) => comps.add(String(x).toLowerCase()));
    if (n.fm.primary_competency) comps.add(String(n.fm.primary_competency).toLowerCase());
  }
  return { skills, competencies: [...comps].sort() };
}

export async function analyzePosting(plugin: ClaudeObsidianPlugin, posting: string, role = ""): Promise<PostingResult> {
  const { skills, competencies } = vaultVocabulary(plugin);
  const reply = await askLLM(
    plugin.settings,
    JOB_POSTING_SYSTEM,
    [{
      role: "user",
      content:
        `SKILL NOTES (the candidate's skills): ${skills.join(", ") || "(none)"}\n` +
        `COMPETENCIES: ${competencies.join(", ") || "(none)"}\n\n` +
        (role ? `ROLE: ${role}\n\n` : "") +
        `JOB POSTING:\n${posting.slice(0, MAX_POSTING)}`,
    }],
    { json: true, maxTokens: 2000 }
  );
  return normalizePosting(extractJson(reply), competencies);
}

/** #7 — Paste a posting → parsed application note with a fit score. */
export function registerJobPosting(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "new-application-from-posting",
    name: "AI: New application from job posting",
    callback: () => new PostingModal(plugin.app, plugin).open(),
  });

  plugin.addCommand({
    id: "score-application-fit",
    name: "AI: Score fit for current application",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      const fm = file && plugin.app.metadataCache.getFileCache(file)?.frontmatter;
      if (!file || String(fm?.type ?? "").toLowerCase() !== "application") return false;
      if (!checking) scoreExisting(plugin, file);
      return true;
    },
  });

  plugin.settingSections.push((tab) => {
    tab.text("Applications folder", "Where 'New application from job posting' creates notes.", "applicationsFolder");
  });
}

async function scoreExisting(plugin: ClaudeObsidianPlugin, file: TFile) {
  const notice = new Notice("AI is scoring fit…", 0);
  try {
    const content = await plugin.app.vault.read(file);
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const jd = sectionText(content, "## Job description");
    if (jd.length < 40) throw new Error("Add the job description under '## Job description' first (or paste the posting there).");
    const r = await analyzePosting(plugin, jd, `${fm.company ?? ""} — ${fm.role ?? ""}`);
    await plugin.app.fileManager.processFrontMatter(file, (f) => {
      f.fit = r.fit;
      f.required_skills = r.required_skills;
      f.competencies = r.competencies;
    });
    const { skills } = vaultVocabulary(plugin);
    await plugin.app.vault.process(file, (c) => replaceSection(c, "## Fit", fitSection(r, skills), "## Timeline"));
    new Notice(`Fit: ${r.fit ?? "?"}/5`);
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}

class PostingModal extends Modal {
  private posting = "";
  private link = "";
  private source = "Company site";
  private result: PostingResult | null = null;

  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText("New application from job posting");
    this.renderInput();
  }

  private renderInput() {
    const { contentEl } = this;
    contentEl.empty();
    const ta = contentEl.createEl("textarea", { cls: "co-posting", attr: { placeholder: "Paste the full job posting here…", rows: "12" } });
    ta.value = this.posting;
    ta.oninput = () => (this.posting = ta.value);
    new Setting(contentEl).setName("Posting link").addText((t) => t.setValue(this.link).onChange((v) => (this.link = v.trim())));
    new Setting(contentEl).setName("Source").setDesc("Handshake, LinkedIn, Company site, …").addText((t) => t.setValue(this.source).onChange((v) => (this.source = v.trim())));
    new Setting(contentEl).addButton((b) =>
      b.setButtonText("Analyze").setCta().onClick(async () => {
        if (this.posting.trim().length < 80) return new Notice("Paste the whole posting first.");
        b.setDisabled(true).setButtonText("Analyzing…");
        try {
          this.result = await analyzePosting(this.plugin, this.posting);
          this.renderPreview();
        } catch (e) {
          this.plugin.showError(e);
          b.setDisabled(false).setButtonText("Analyze");
        }
      })
    );
    window.setTimeout(() => ta.focus(), 0);
  }

  private renderPreview() {
    const r = this.result!;
    const { contentEl } = this;
    contentEl.empty();
    const head = contentEl.createDiv("co-posting-head");
    head.createEl("h3", { text: `${r.company} — ${r.role}` });
    head.createDiv({ text: `Fit ${r.fit ?? "?"}/5`, cls: `co-fit co-fit-${r.fit ?? 0}` });
    const facts = [r.location, r.salary, r.deadline && `Deadline ${r.deadline}`].filter(Boolean).join(" · ");
    if (facts) contentEl.createDiv({ text: facts, cls: "co-muted" });
    const ul = contentEl.createEl("ul");
    r.fit_reasons.forEach((x) => ul.createEl("li", { text: x }));
    if (r.missing_skills.length) contentEl.createDiv({ text: `Gaps: ${r.missing_skills.join(", ")}`, cls: "co-muted" });

    const dups = findDuplicatesOf(
      { path: "(new)", company: r.company, role: r.role },
      notesOfType(this.app, "application").map((n) => ({ path: n.file.path, company: String(n.fm.company ?? ""), role: String(n.fm.role ?? "") }))
    );
    if (dups.length) {
      contentEl.createDiv({
        text: `⚠️ Possible duplicate of: ${dups.map((d) => d.path.split("/").pop()!.replace(/\.md$/, "")).join(", ")}`,
        cls: "co-warning",
      });
    }

    new Setting(contentEl)
      .addButton((b) => b.setButtonText("Back").onClick(() => this.renderInput()))
      .addButton((b) => b.setButtonText(dups.length ? "Create anyway" : "Create note").setCta().onClick(() => this.create()));
  }

  private async create() {
    const r = this.result!;
    try {
      const { skills } = vaultVocabulary(this.plugin);
      const today = todayIso();
      const { fileName, content } = buildApplicationNote(r, { link: this.link, source: this.source, today, posting: this.posting, skillNotes: skills });
      const folder = normalizePath(this.plugin.settings.applicationsFolder || "04 Job Search/Applications");
      await this.plugin.ensureFolder(folder);
      const file = await this.app.vault.create(this.plugin.uniquePath(`${folder}/${fileName}.md`), content);
      await this.app.workspace.getLeaf("tab").openFile(file);
      this.close();
      new Notice(`Created ${file.basename} (fit ${r.fit ?? "?"}/5).`);
    } catch (e) {
      this.plugin.showError(e);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

