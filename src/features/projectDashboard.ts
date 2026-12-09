import { debounce, ItemView, normalizePath, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { detectProjectSettings, groupProjects, ProjectInput } from "../lib/projects";
import { splitList } from "../settings";

export const DASHBOARD_VIEW_TYPE = "project-health-view";

/** #9 — Live project status board in the right sidebar. */
export function registerProjectDashboard(plugin: ClaudeObsidianPlugin) {
  plugin.registerView(DASHBOARD_VIEW_TYPE, (leaf) => new ProjectDashboardView(leaf, plugin));
  plugin.addRibbonIcon("layout-dashboard", "Open project dashboard", () => openDashboard(plugin));
  plugin.addCommand({ id: "open-project-dashboard", name: "Open project dashboard", callback: () => openDashboard(plugin) });
}

async function openDashboard(plugin: ClaudeObsidianPlugin) {
  const { workspace } = plugin.app;
  const existing = workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)[0];
  if (existing) {
    workspace.revealLeaf(existing);
    return;
  }
  const leaf = workspace.getRightLeaf(false);
  if (!leaf) return;
  await leaf.setViewState({ type: DASHBOARD_VIEW_TYPE, active: true });
  workspace.revealLeaf(leaf);
}

export class ProjectDashboardView extends ItemView {
  private bodyEl!: HTMLElement;
  private collapsed = new Set<string>();
  // Many files can change at once (e.g. batch edits) — redraw at most every 300 ms.
  private scheduleRender = debounce(() => this.render(), 300, true);

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeObsidianPlugin) {
    super(leaf);
  }

  getViewType() { return DASHBOARD_VIEW_TYPE; }
  getDisplayText() { return "Project dashboard"; }
  getIcon() { return "layout-dashboard"; }

  async onOpen() {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("co-dashboard");

    const header = root.createDiv("co-dash-header");
    header.createEl("h4", { text: "Projects" });
    const refresh = header.createEl("button", { text: "↻ Refresh", attr: { "aria-label": "Refresh" } });
    refresh.onclick = () => this.render();

    this.bodyEl = root.createDiv("co-dash-body");

    const inProjects = (path: string) => this.isProjectPath(path);
    this.registerEvent(this.app.metadataCache.on("changed", (f) => inProjects(f.path) && this.scheduleRender()));
    this.registerEvent(this.app.vault.on("delete", (f) => inProjects(f.path) && this.scheduleRender()));
    this.registerEvent(
      this.app.vault.on("rename", (f, old) => (inProjects(f.path) || inProjects(old)) && this.scheduleRender())
    );
    // On startup the metadata cache may still be indexing; redraw once it has resolved.
    this.registerEvent(this.app.metadataCache.on("resolved", () => this.scheduleRender()));
    this.render();
  }

  private folder(): string {
    const f = normalizePath(this.plugin.settings.projectsFolder || "/");
    return f === "/" ? "" : f + "/";
  }

  private isProjectPath(path: string): boolean {
    return path.endsWith(".md") && path.startsWith(this.folder());
  }

  /**
   * If the configured projects folder doesn't exist (e.g. the default "Projects" in a vault that
   * uses "03 Projects"), detect the folder and status values from `type: project` notes.
   */
  private async autoDetect(): Promise<boolean> {
    const s = this.plugin.settings;
    const folder = normalizePath(s.projectsFolder || "/");
    if (folder === "/" || this.app.vault.getAbstractFileByPath(folder)) return false;
    const detected = detectProjectSettings(
      this.app.vault.getMarkdownFiles().map((f) => {
        const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
        return { path: f.path, type: fm?.type, status: fm?.status };
      })
    );
    if (!detected) return false;
    s.projectsFolder = detected.folder || "/";
    s.projectStatuses = detected.statuses.join(", ");
    await this.plugin.saveSettings();
    new Notice(`Project dashboard: using "${s.projectsFolder}" with statuses ${s.projectStatuses}. Change this in settings.`);
    return true;
  }

  async render() {
    if (!this.bodyEl) return;
    await this.autoDetect();
    const { settings } = this.plugin;
    const statuses = splitList(settings.projectStatuses);
    const hidden = settings.hideShipped && statuses.length ? [statuses[statuses.length - 1]] : [];

    let files = this.app.vault.getMarkdownFiles().filter((f) => this.isProjectPath(f.path));
    // If the folder uses `type: project`, skip other notes in it (indexes, READMEs, …).
    const typed = files.filter((f) => String(this.app.metadataCache.getFileCache(f)?.frontmatter?.type ?? "").toLowerCase() === "project");
    if (typed.length) files = typed;

    const inputs: ProjectInput[] = files
      .map((f) => {
        const cache = this.app.metadataCache.getFileCache(f);
        return {
          path: f.path,
          name: f.basename,
          status: cache?.frontmatter?.status,
          priority: cache?.frontmatter?.priority,
          taskMarks: (cache?.listItems ?? []).filter((li) => li.task !== undefined).map((li) => li.task as string),
        };
      });

    const groups = groupProjects(inputs, statuses, hidden);
    this.bodyEl.empty();

    if (!inputs.length) {
      const empty = this.bodyEl.createDiv("co-dash-empty");
      empty.createEl("p", { text: `No notes found in "${settings.projectsFolder || "/"}".` });
      empty.createEl("p", {
        text: "Add notes there with a `status` (e.g. Active, Blocked, Shipped) and optional `priority` property, plus - [ ] tasks.",
      });
      return;
    }

    for (const group of groups) {
      const section = this.bodyEl.createDiv("co-dash-group");
      const title = section.createDiv({ cls: "co-dash-group-title" });
      const isCollapsed = this.collapsed.has(group.status);
      title.setText(`${isCollapsed ? "▸" : "▾"} ${group.status} (${group.cards.length})`);
      title.addClass(`co-status-${group.status.toLowerCase().replace(/\W+/g, "-")}`);
      title.onclick = () => {
        if (isCollapsed) this.collapsed.delete(group.status);
        else this.collapsed.add(group.status);
        this.render();
      };
      if (isCollapsed) continue;

      for (const card of group.cards) {
        const el = section.createDiv({ cls: "co-card", attr: { "aria-label": `Open ${card.name}` } });
        const top = el.createDiv("co-card-top");
        top.createSpan({ text: card.name, cls: "co-card-name" });
        if (card.priority) top.createSpan({ text: card.priority, cls: `co-priority co-priority-${card.priority.toLowerCase()}` });

        const bar = el.createDiv("co-progress");
        const fill = bar.createDiv("co-progress-fill");
        fill.style.width = `${card.percent}%`;
        if (card.percent === 100) fill.addClass("is-complete");

        el.createDiv({
          cls: "co-card-meta",
          text: card.total ? `${card.done}/${card.total} tasks · ${card.percent}%` : "No tasks",
        });

        el.onclick = (evt) => {
          const file = this.app.vault.getAbstractFileByPath(card.path);
          if (file instanceof TFile) this.app.workspace.getLeaf(evt.ctrlKey || evt.metaKey ? "tab" : false).openFile(file);
        };
      }
    }
  }
}
