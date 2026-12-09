import { moment, normalizePath, Notice, Plugin, TFile, TFolder } from "obsidian";
import { DEFAULT_SETTINGS, PluginSettings, PluginSettingsTab, SettingsSection } from "./settings";
import { ChatView, CHAT_VIEW_TYPE } from "./features/chatView";
import { registerAiFeatures } from "./features/ai";
import { registerTableConverter } from "./features/tableConverter";
import { registerSnippetSearch } from "./features/snippetSearch";
import { registerQuickLog } from "./features/quickLog";
import { registerFrontmatterBatch } from "./features/frontmatterBatch";
import { registerCarryForward } from "./features/carryForward";
import { ProjectDashboardView, DASHBOARD_VIEW_TYPE, registerProjectDashboard } from "./features/projectDashboard";
import { registerGitHubNotes } from "./features/githubNotes";
import { registerJobAnalytics } from "./features/jobAnalytics";
import { registerFollowUps } from "./features/followUps";
import { registerAutoTimeline } from "./features/autoTimeline";
import { registerDuplicates } from "./features/duplicates";
import { registerJobPosting } from "./features/jobPosting";
import { registerStoryMatcher } from "./features/storyMatcher";
import { registerStoryGaps } from "./features/storyGaps";
import { registerLectureCleanup } from "./features/lectureCleanup";
import { registerFlashcardQuiz } from "./features/flashcards";
import { registerExamPrep } from "./features/examPrep";
import { registerGrades } from "./features/grades";
import { registerSkillsMatrix } from "./features/skillsMatrix";
import { registerBulletBank } from "./features/bulletBank";
import { registerReadmeGenerator } from "./features/readmeGenerator";
import { registerLinkedInPost } from "./features/linkedinPost";
import { registerStaleTasks } from "./features/staleTasks";
import { registerInboxSorter } from "./features/inboxSorter";
import { registerPropertyChecker } from "./features/propertyChecker";
import { registerWeeklyStats } from "./features/weeklyStats";
import { registerSessionLog } from "./features/sessionLog";
import { registerFolderIndex } from "./features/folderIndex";
import { registerConsolidation } from "./features/consolidation";

export default class ClaudeObsidianPlugin extends Plugin {
  settings!: PluginSettings;
  /** Settings-tab sections added by feature modules. */
  settingSections: SettingsSection[] = [];
  private lastFile: TFile | null = null;

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new PluginSettingsTab(this.app, this));

    // Chat panel
    this.registerView(CHAT_VIEW_TYPE, (leaf) => new ChatView(leaf, this));
    this.addRibbonIcon("message-square", "Open AI chat", () => this.openChat());
    this.addCommand({ id: "open-chat", name: "AI: Open chat panel", callback: () => this.openChat() });

    // Remember the last markdown note so the chat panel knows the "current" note even when it has focus.
    this.lastFile = this.app.workspace.getActiveFile();
    this.registerEvent(
      this.app.workspace.on("file-open", (f) => {
        if (f && f.extension === "md") this.lastFile = f;
      })
    );

    // Feature modules
    registerAiFeatures(this);
    registerTableConverter(this);
    registerSnippetSearch(this);
    registerQuickLog(this);
    registerFrontmatterBatch(this);
    registerCarryForward(this);
    registerProjectDashboard(this);
    registerGitHubNotes(this);
    registerJobAnalytics(this);
    registerFollowUps(this);
    registerAutoTimeline(this);
    registerDuplicates(this);
    registerJobPosting(this);
    registerStoryMatcher(this);
    registerStoryGaps(this);
    registerLectureCleanup(this);
    registerFlashcardQuiz(this);
    registerExamPrep(this);
    registerGrades(this);
    registerSkillsMatrix(this);
    registerBulletBank(this);
    registerReadmeGenerator(this);
    registerLinkedInPost(this);
    registerStaleTasks(this);
    registerInboxSorter(this);
    registerPropertyChecker(this);
    registerWeeklyStats(this);
    registerSessionLog(this);
    registerFolderIndex(this);
    registerConsolidation(this);
  }

  /** Redraws open dashboards (e.g. after a settings change). */
  refreshDashboards() {
    for (const leaf of this.app.workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)) {
      if (leaf.view instanceof ProjectDashboardView) leaf.view.render();
    }
  }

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

  // ---------- shared helpers ----------

  /** Creates a folder (and any missing parents). */
  async ensureFolder(path: string) {
    const parts = normalizePath(path).split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) await this.app.vault.createFolder(current);
      else if (!(existing instanceof TFolder)) throw new Error(`"${current}" is a file, not a folder.`);
    }
  }

  /** Creates or overwrites the note at `path` (creating folders) and returns it. Optionally opens it in a new tab. */
  async writeNote(path: string, content: string, open = true): Promise<TFile> {
    path = normalizePath(path);
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (folder) await this.ensureFolder(folder);
    const existing = this.app.vault.getAbstractFileByPath(path);
    const file = existing instanceof TFile ? (await this.app.vault.modify(existing, content), existing) : await this.app.vault.create(path, content);
    if (open) await this.app.workspace.getLeaf("tab").openFile(file);
    return file;
  }

  /** Returns `path`, or `path` with " 2", " 3"… added if it already exists. */
  uniquePath(path: string): string {
    if (!this.app.vault.getAbstractFileByPath(path)) return path;
    const base = path.replace(/\.md$/, "");
    let i = 2;
    while (this.app.vault.getAbstractFileByPath(`${base} ${i}.md`)) i++;
    return `${base} ${i}.md`;
  }

  /** Daily notes (folder and filename format from the Daily notes settings), newest first. */
  dailyNotes(): { file: TFile; date: moment.Moment }[] {
    const fmt = this.settings.dailyDateFormat || "YYYY-MM-DD";
    const folder = normalizePath(this.settings.dailyFolder || "/");
    const out: { file: TFile; date: moment.Moment }[] = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      const inFolder = folder === "/" ? !file.path.includes("/") : file.parent?.path === folder;
      if (!inFolder) continue;
      const date = moment(file.basename, fmt, true);
      if (date.isValid()) out.push({ file, date });
    }
    return out.sort((a, b) => b.date.valueOf() - a.date.valueOf());
  }

  /** Today's daily note, created (with its folder) if it doesn't exist yet. */
  async todayNote(): Promise<TFile> {
    const fmt = this.settings.dailyDateFormat || "YYYY-MM-DD";
    const folder = normalizePath(this.settings.dailyFolder || "/");
    const path = normalizePath(`${folder === "/" ? "" : folder + "/"}${moment().format(fmt)}.md`);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) return existing;
    if (folder !== "/") await this.ensureFolder(folder);
    return this.app.vault.create(path, "");
  }

  showError(err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Claude-Obsidian]", err);
    new Notice(msg, 8000);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
