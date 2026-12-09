import { normalizePath, Notice, Plugin, TFile, TFolder } from "obsidian";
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

  /** Returns `path`, or `path` with " 2", " 3"… added if it already exists. */
  uniquePath(path: string): string {
    if (!this.app.vault.getAbstractFileByPath(path)) return path;
    const base = path.replace(/\.md$/, "");
    let i = 2;
    while (this.app.vault.getAbstractFileByPath(`${base} ${i}.md`)) i++;
    return `${base} ${i}.md`;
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
