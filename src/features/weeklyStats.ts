import { moment, normalizePath, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { datedLines, doneDates, WeekInput, weekStats, weekStatsMarkdown } from "../lib/weekly";
import { replaceSection, sectionText } from "../lib/sections";
import { parseDate, toIso, todayIso } from "../lib/dates";
import { notesOfType } from "../vaultData";

const HEADING = "## 📊 Week in numbers";

/** #20 — Fill the weekly note with what actually happened: applications, status changes, tasks, projects, classes. */
export function registerWeeklyStats(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({ id: "weekly-review-stats", name: "Update weekly review stats", callback: () => update(plugin) });
  plugin.settingSections.push((tab) => {
    tab.heading("Weekly review stats");
    tab.text("Weekly notes folder", "Same as your Periodic Notes weekly folder.", "weeklyFolder");
    tab.text("Weekly note format", "Moment.js format, same as Periodic Notes (e.g. gggg-[W]ww).", "weeklyFormat");
  });
}

const iso = (v: unknown) => {
  const d = parseDate(v);
  return d ? toIso(d) : "";
};

async function update(plugin: ClaudeObsidianPlugin) {
  const { app, settings } = plugin;
  try {
    const folder = normalizePath(settings.weeklyFolder || "01 Daily/Weekly");
    const format = settings.weeklyFormat || "gggg-[W]ww";

    // The week: the open weekly note's week, else this week.
    const active = app.workspace.getActiveFile();
    const parsed = active && active.parent?.path === folder ? moment(active.basename, format, true) : null;
    const week = parsed?.isValid() ? parsed : moment();
    const start = week.clone().startOf("week").format("YYYY-MM-DD");
    const end = week.clone().endOf("week").format("YYYY-MM-DD");
    const path = `${folder}/${week.format(format)}.md`;

    const input: WeekInput = { applications: [], doneTasks: [], projects: [], lectures: [] };
    for (const { file, fm } of notesOfType(app, "application")) {
      input.applications.push({ name: file.basename, applied: iso(fm.applied), status: String(fm.status ?? ""), timeline: sectionText(await app.vault.cachedRead(file), "## Timeline") });
    }
    for (const file of app.vault.getMarkdownFiles()) {
      if (/^templates\//i.test(file.path)) continue;
      const items = app.metadataCache.getFileCache(file)?.listItems ?? [];
      if (!items.some((li) => li.task === "x" || li.task === "X")) continue;
      const dates = doneDates(await app.vault.cachedRead(file));
      if (dates.length) input.doneTasks.push({ path: file.path, dates });
    }
    for (const { file, fm } of notesOfType(app, "project")) {
      const log = sectionText(await app.vault.cachedRead(file), "## Log");
      input.projects.push({ name: file.basename, logDates: datedLines(log).map((l) => l.date), lastPush: iso(fm.last_push) || undefined });
    }
    for (const { file, fm } of notesOfType(app, "lecture")) {
      const cls = String(Array.isArray(fm.class) ? fm.class[0] : fm.class ?? "").replace(/^\[\[|\]\]$/g, "").split("|")[0].split("/").pop() || "Other";
      input.lectures.push({ className: cls, date: iso(fm.date) || iso(fm.created) || toIso(new Date(file.stat.ctime)) });
    }

    const body = weekStatsMarkdown(weekStats(input, start, end), todayIso());
    let file = app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      file = await plugin.writeNote(path, `---\ntype: weekly\nweek: ${week.format(format)}\n---\n# ${week.format(format)}\n`, false);
    }
    await app.vault.process(file as TFile, (content) => replaceSection(content, HEADING, body, "## 🧠 Reflection"));
    if (app.workspace.getActiveFile() !== file) await app.workspace.getLeaf("tab").openFile(file as TFile);
    new Notice(`Weekly stats updated (${start} → ${end}).`);
  } catch (e) {
    plugin.showError(e);
  }
}
