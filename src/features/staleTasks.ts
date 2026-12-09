import { App, Modal, moment, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { cancelTask, completeTask, findStaleTasks, replaceTaskLine, rescheduleTask, StaleTask, TaskSource } from "../lib/staleTasks";
import { addDays, todayIso } from "../lib/dates";

/** #17 — Walk through overdue and long-untouched tasks one at a time. */
export function registerStaleTasks(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "review-stale-tasks",
    name: "Review stale tasks",
    callback: async () => {
      const tasks = await collect(plugin);
      if (!tasks.length) return new Notice("No stale tasks. Nice.");
      new StaleTaskModal(plugin.app, plugin, tasks).open();
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Stale task review");
    tab.number("Stale after (days)", "Tasks with no due date count as stale when their note hasn't been edited for this many days.", "staleTaskDays");
    tab.text("Ignore folders", "Comma-separated folders to skip (templates, archives).", "staleTaskIgnore");
  });
}

async function collect(plugin: ClaudeObsidianPlugin): Promise<StaleTask[]> {
  const { app, settings } = plugin;
  const ignore = settings.staleTaskIgnore.split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  const sources: TaskSource[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    if (ignore.some((f) => file.path === f || file.path.startsWith(f + "/"))) continue;
    // Only read notes that the metadata cache says have an open task.
    const items = app.metadataCache.getFileCache(file)?.listItems ?? [];
    if (!items.some((li) => li.task === " ")) continue;
    sources.push({ path: file.path, modified: moment(file.stat.mtime).format("YYYY-MM-DD"), content: await app.vault.cachedRead(file) });
  }
  return findStaleTasks(sources, todayIso(), settings.staleTaskDays || 14);
}

class StaleTaskModal extends Modal {
  private i = 0;
  private counts = { done: 0, moved: 0, dropped: 0, skipped: 0 };

  constructor(app: App, private plugin: ClaudeObsidianPlugin, private tasks: StaleTask[]) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("co-stale");
    this.render();
  }

  private render() {
    const el = this.contentEl;
    el.empty();
    if (this.i >= this.tasks.length) {
      this.titleEl.setText("All caught up");
      const c = this.counts;
      el.createEl("p", { text: `Done ${c.done} · rescheduled ${c.moved} · dropped ${c.dropped} · skipped ${c.skipped}` });
      el.createEl("button", { text: "Close", cls: "mod-cta" }).onclick = () => this.close();
      return;
    }
    const t = this.tasks[this.i];
    this.titleEl.setText(`Stale task ${this.i + 1} of ${this.tasks.length}`);
    el.createDiv({ cls: "co-stale-text", text: t.text });
    const meta = el.createDiv({ cls: "co-muted" });
    meta.createSpan({ text: `${t.reason} · ` });
    const link = meta.createEl("a", { text: t.path.split("/").pop()!.replace(/\.md$/, ""), cls: "internal-link" });
    link.onclick = () => this.openTask(t);

    const row = el.createDiv({ cls: "co-stale-buttons" });
    const next = addDays(todayIso(), 7);
    const btn = (label: string, cls: string, fn: () => void) => {
      const b = row.createEl("button", { text: label, cls });
      b.onclick = fn;
    };
    btn("Done", "mod-cta", () => this.act(t, (l) => completeTask(l, todayIso()), "done"));
    btn(`Due ${moment(next).format("ddd MMM D")}`, "", () => this.act(t, (l) => rescheduleTask(l, next), "moved"));
    btn("Drop", "mod-warning", () => this.act(t, (l) => cancelTask(l, todayIso()), "dropped"));
    btn("Skip", "", () => {
      this.counts.skipped++;
      this.i++;
      this.render();
    });
    const sameNote = this.tasks.slice(this.i).filter((x) => x.path === t.path).length;
    if (sameNote > 1)
      btn(`Skip note (${sameNote})`, "", () => {
        const rest = this.tasks.slice(this.i + 1).filter((x) => x.path !== t.path);
        this.counts.skipped += sameNote;
        this.tasks = [...this.tasks.slice(0, this.i), ...rest];
        this.render();
      });
    btn("Open", "", () => this.openTask(t));
  }

  private async act(t: StaleTask, change: (line: string) => string, kind: "done" | "moved" | "dropped") {
    const file = this.app.vault.getAbstractFileByPath(t.path);
    if (!(file instanceof TFile)) return new Notice("That note no longer exists.");
    let ok = true;
    await this.app.vault.process(file, (content) => {
      const out = replaceTaskLine(content, t.line, t.raw, change(t.raw));
      if (out === null) {
        ok = false;
        return content;
      }
      return out;
    });
    if (!ok) new Notice("That task changed since the review started — skipped it.");
    else this.counts[kind]++;
    this.i++;
    this.render();
  }

  private async openTask(t: StaleTask) {
    const file = this.app.vault.getAbstractFileByPath(t.path);
    if (!(file instanceof TFile)) return;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file, { eState: { line: t.line } });
  }

  onClose() {
    this.contentEl.empty();
  }
}
