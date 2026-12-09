import { debounce, ItemView, moment, Notice, WorkspaceLeaf } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { bars, openView, pct, section, tile } from "./ui";
import { ApplicationRecord, computeJobStats, filterByDays, GroupStat, JobStats, toApplication } from "../lib/jobs";
import { sectionText } from "../lib/sections";
import { todayIso } from "../lib/dates";
import { notesOfType } from "../vaultData";

export const JOB_ANALYTICS_VIEW = "job-analytics-view";
const SMALL_SAMPLE = 5;

/** #3 — Funnel, response rates by source/role/location, monthly volume and time to response. */
export function registerJobAnalytics(plugin: ClaudeObsidianPlugin) {
  plugin.registerView(JOB_ANALYTICS_VIEW, (leaf) => new JobAnalyticsView(leaf, plugin));
  plugin.addRibbonIcon("bar-chart-3", "Open job search analytics", () => openAnalytics(plugin));
  plugin.addCommand({ id: "open-job-analytics", name: "Open job search analytics", callback: () => openAnalytics(plugin) });
  plugin.addCommand({ id: "save-job-analytics", name: "Save job search analytics as a note", callback: () => saveSnapshot(plugin) });
  plugin.settingSections.push((tab) => {
    tab.heading("Job search");
    tab.text("Analytics snapshot note", "Where 'Save job search analytics as a note' writes (overwritten each time).", "jobStatsPath");
  });
}

function openAnalytics(plugin: ClaudeObsidianPlugin) {
  return openView(plugin, JOB_ANALYTICS_VIEW);
}

/** Reads every `type: application` note (frontmatter + its ## Timeline section). */
async function loadData(plugin: ClaudeObsidianPlugin): Promise<{ apps: ApplicationRecord[]; timelines: Record<string, string> }> {
  const notes = notesOfType(plugin.app, "application");
  const timelines: Record<string, string> = {};
  await Promise.all(
    notes.map(async (n) => {
      timelines[n.file.path] = sectionText(await plugin.app.vault.cachedRead(n.file), "## Timeline");
    })
  );
  return { apps: notes.map((n) => toApplication(n.file.path, n.fm)), timelines };
}

const RANGES: Record<string, number | null> = { "All time": null, "Last 180 days": 180, "Last 90 days": 90, "Last 30 days": 30 };

export class JobAnalyticsView extends ItemView {
  private range = "All time";
  private root!: HTMLElement;
  private scheduleRender = debounce(() => this.render(), 500, true);

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeObsidianPlugin) {
    super(leaf);
  }

  getViewType() { return JOB_ANALYTICS_VIEW; }
  getDisplayText() { return "Job search analytics"; }
  getIcon() { return "bar-chart-3"; }

  async onOpen() {
    this.root = this.containerEl.children[1] as HTMLElement;
    this.root.addClass("co-analytics");
    this.registerEvent(
      this.app.metadataCache.on("changed", (_f, _d, cache) => {
        if (String(cache.frontmatter?.type ?? "").toLowerCase() === "application") this.scheduleRender();
      })
    );
    this.registerEvent(this.app.metadataCache.on("resolved", () => this.scheduleRender()));
    await this.render();
  }

  async render() {
    if (!this.root) return;
    const { apps, timelines } = await loadData(this.plugin);
    const filtered = filterByDays(apps, RANGES[this.range], todayIso());
    const s = computeJobStats(filtered, timelines);
    const root = this.root;
    root.empty();

    // Filter row (one row, above the charts).
    const bar = root.createDiv("co-an-filters");
    bar.createEl("h3", { text: "Job search analytics" });
    const sel = bar.createEl("select", { cls: "dropdown" });
    Object.keys(RANGES).forEach((r) => sel.createEl("option", { text: r, value: r }));
    sel.value = this.range;
    sel.onchange = () => {
      this.range = sel.value;
      this.render();
    };
    const save = bar.createEl("button", { text: "Save as note" });
    save.onclick = () => saveSnapshot(this.plugin);

    if (!apps.length) {
      root.createEl("p", { text: "No notes with `type: application` found.", cls: "co-muted" });
      return;
    }

    // Headline stat tiles.
    const tiles = root.createDiv("co-an-tiles");
    tile(tiles, String(s.submitted), "applications submitted");
    tile(tiles, pct(s.responseRate), `heard back (${s.heardBack})`);
    tile(tiles, pct(s.interviewRate), `reached interviews (${s.interviews})`);
    tile(tiles, String(s.offers), s.offers === 1 ? "offer" : "offers");
    tile(tiles, s.medianResponseDays === null ? "—" : `${s.medianResponseDays}d`, `median time to response (n=${s.responseSamples})`);

    // Funnel.
    section(root, "Funnel", "Each bar is a share of submitted applications.");
    bars(root, [
      ["Submitted", s.submitted],
      ["Heard back", s.heardBack],
      ["Interview", s.interviews],
      ["Offer", s.offers],
    ], s.submitted);
    bars(root, [
      ["Ghosted", s.ghosted],
      ["Rejected", s.rejected],
      ["Still waiting (applied)", s.pending],
    ], s.submitted, "Outcomes");

    groupTable(root, "By source", s.bySource);
    groupTable(root, "By role type", s.byRole);
    groupTable(root, "By location", s.byLocation);

    section(root, "Applications per month", "By applied date.");
    const maxMonth = Math.max(1, ...s.byMonth.map((m) => m.count));
    bars(root, s.byMonth.map((m) => [moment(m.month, "YYYY-MM").format("MMM YYYY"), m.count]), maxMonth, undefined, false);

    const notes: string[] = [];
    if (s.missingApplied) notes.push(`${s.missingApplied} submitted applications have no \`applied\` date (left out of the monthly chart and time to response).`);
    if (s.missingSource) notes.push(`${s.missingSource} have no \`source\`.`);
    notes.push("Time to response ignores same-day replies: imported notes often store the last update as the applied date.");
    notes.push(`Groups with fewer than ${SMALL_SAMPLE} applications are marked "small sample" — don't read much into their rates.`);
    const dq = root.createDiv("co-an-notes");
    dq.createEl("h4", { text: "About this data" });
    const ul = dq.createEl("ul");
    notes.forEach((n) => ul.createEl("li", { text: n }));
  }
}

function groupTable(parent: HTMLElement, title: string, groups: GroupStat[]) {
  section(parent, title, "Response rate = heard back ÷ submitted. Bars show response rate.");
  const table = parent.createEl("table", { cls: "co-an-table" });
  const head = table.createEl("thead").createEl("tr");
  ["", "Submitted", "Heard back", "Response rate", "Interviews"].forEach((h) => head.createEl("th", { text: h }));
  const body = table.createEl("tbody");
  for (const g of groups) {
    const tr = body.createEl("tr");
    const name = tr.createEl("td", { text: g.key });
    if (g.submitted < SMALL_SAMPLE) name.createSpan({ text: " small sample", cls: "co-an-small" });
    tr.createEl("td", { text: String(g.submitted), cls: "co-num" });
    tr.createEl("td", { text: String(g.heardBack), cls: "co-num" });
    const rateCell = tr.createEl("td", { cls: "co-an-ratecell" });
    const track = rateCell.createDiv("co-an-track");
    const fill = track.createDiv({ cls: "co-an-fill", attr: { "aria-label": `${g.key}: ${pct(g.responseRate)} response rate` } });
    fill.style.width = `${Math.max(g.responseRate * 100, g.heardBack ? 0.5 : 0)}%`;
    rateCell.createSpan({ text: pct(g.responseRate), cls: "co-num" });
    tr.createEl("td", { text: String(g.interviews), cls: "co-num" });
  }
}

// ---------- Markdown snapshot ----------

function groupMd(title: string, groups: GroupStat[]): string {
  const rows = groups.map(
    (g) => `| ${g.key}${g.submitted < SMALL_SAMPLE ? " *(small sample)*" : ""} | ${g.submitted} | ${g.heardBack} | ${pct(g.responseRate)} | ${g.interviews} |`
  );
  return [`## ${title}`, "| | Submitted | Heard back | Response rate | Interviews |", "|---|---:|---:|---:|---:|", ...rows].join("\n");
}

export function statsMarkdown(s: JobStats, today: string): string {
  return [
    "---",
    "type: dashboard",
    `updated: ${today}`,
    "---",
    "# Job search analytics",
    "",
    `*Generated ${today} by Claude-Obsidian. Re-run "Save job search analytics as a note" to refresh.*`,
    "",
    `- **Submitted:** ${s.submitted} (of ${s.total} application notes)`,
    `- **Heard back:** ${s.heardBack} (${pct(s.responseRate)})`,
    `- **Interviews:** ${s.interviews} (${pct(s.interviewRate)})`,
    `- **Offers:** ${s.offers}`,
    `- **Ghosted / rejected / still waiting:** ${s.ghosted} / ${s.rejected} / ${s.pending}`,
    `- **Median time to response:** ${s.medianResponseDays === null ? "n/a" : `${s.medianResponseDays} days`} (n=${s.responseSamples})`,
    "",
    groupMd("By source", s.bySource),
    "",
    groupMd("By role type", s.byRole),
    "",
    groupMd("By location", s.byLocation),
    "",
    "## Applications per month",
    "| Month | Applications |",
    "|---|---:|",
    ...s.byMonth.map((m) => `| ${m.month} | ${m.count} |`),
    "",
  ].join("\n");
}

async function saveSnapshot(plugin: ClaudeObsidianPlugin) {
  try {
    const { apps, timelines } = await loadData(plugin);
    const md = statsMarkdown(computeJobStats(apps, timelines), todayIso());
    await plugin.writeNote(plugin.settings.jobStatsPath || "Dashboards/Job Search Analytics.md", md);
    new Notice("Saved job search analytics.");
  } catch (e) {
    plugin.showError(e);
  }
}
