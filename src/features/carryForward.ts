import { moment, normalizePath, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { extractOpenTasks, insertTasksUnderHeading, markForwarded } from "../lib/tasks";

/** #6 — Pull unchecked tasks from the most recent earlier daily note into today's note. */
export function registerCarryForward(plugin: ClaudeObsidianPlugin) {
  plugin.addRibbonIcon("calendar-check", "Carry forward unfinished tasks", () => carryForward(plugin));
  plugin.addCommand({
    id: "carry-forward-tasks",
    name: "Carry forward unfinished tasks to today",
    callback: () => carryForward(plugin),
  });
}

async function carryForward(plugin: ClaudeObsidianPlugin) {
  const { app, settings } = plugin;
  const fmt = settings.dailyDateFormat || "YYYY-MM-DD";
  const folder = normalizePath(settings.dailyFolder || "/");
  const inFolder = (f: TFile) => (folder === "/" ? !f.path.includes("/") : f.parent?.path === folder);
  const today = moment().startOf("day");

  try {
    // Find the most recent daily note strictly before today.
    let previous: { file: TFile; date: moment.Moment } | null = null;
    for (const f of app.vault.getMarkdownFiles()) {
      if (!inFolder(f)) continue;
      const d = moment(f.basename, fmt, true);
      if (!d.isValid() || !d.isBefore(today)) continue;
      if (!previous || d.isAfter(previous.date)) previous = { file: f, date: d };
    }
    if (!previous) {
      new Notice(`No earlier daily note found in "${settings.dailyFolder || "/"}" with format ${fmt}.`);
      return;
    }

    const tasks = extractOpenTasks(await app.vault.read(previous.file));
    if (!tasks.length) {
      new Notice(`No unfinished tasks in ${previous.file.basename}. 🎉`);
      return;
    }

    // Open (or create) today's note.
    const todayPath = normalizePath(`${folder === "/" ? "" : folder + "/"}${today.format(fmt)}.md`);
    let todayFile = app.vault.getAbstractFileByPath(todayPath);
    if (!(todayFile instanceof TFile)) {
      if (folder !== "/") await plugin.ensureFolder(folder);
      todayFile = await app.vault.create(todayPath, "");
    }
    const target = todayFile as TFile;

    let added: string[] = [];
    await app.vault.process(target, (content) => {
      const r = insertTasksUnderHeading(content, settings.carryHeading || "## Carry-Forward", tasks);
      added = r.added;
      return r.content;
    });

    if (settings.markCarried) {
      await app.vault.process(previous.file, (c) => markForwarded(c, tasks));
    }

    await app.workspace.getLeaf(false).openFile(target);
    new Notice(
      added.length
        ? `Carried ${added.length} task(s) from ${previous.file.basename}.`
        : `All ${tasks.length} task(s) from ${previous.file.basename} are already in today's note.`
    );
  } catch (err) {
    plugin.showError(err);
  }
}
