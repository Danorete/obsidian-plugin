import { moment, Notice } from "obsidian";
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
  const today = moment().startOf("day");

  try {
    // Most recent daily note strictly before today (dailyNotes() is newest first).
    const previous = plugin.dailyNotes().find((n) => n.date.isBefore(today));
    if (!previous) {
      new Notice(`No earlier daily note found in "${settings.dailyFolder || "/"}" with format ${settings.dailyDateFormat || "YYYY-MM-DD"}.`);
      return;
    }

    const tasks = extractOpenTasks(await app.vault.read(previous.file));
    if (!tasks.length) {
      new Notice(`No unfinished tasks in ${previous.file.basename}. 🎉`);
      return;
    }

    const target = await plugin.todayNote();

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
