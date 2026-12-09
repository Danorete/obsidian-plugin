import { App, debounce, Modal, Notice } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { computeFollowUps, FollowUp } from "../lib/followups";
import { addDays, todayIso } from "../lib/dates";
import { addTimelineEntry, allApplications, fileOf } from "./jobCommon";

/** #4 — Status-bar count of due follow-ups, with a modal to act on them. */
export function registerFollowUps(plugin: ClaudeObsidianPlugin) {
  const item = plugin.addStatusBarItem();
  item.addClass("mod-clickable", "co-followups");
  item.setAttr("aria-label", "Application follow-ups");
  const compute = () =>
    computeFollowUps(allApplications(plugin), todayIso(), {
      staleDays: plugin.settings.followUpDays,
      remindUnanswered: plugin.settings.followUpUnanswered,
    });
  const update = () => {
    const n = plugin.settings.followUpStatusBar ? compute().length : 0;
    item.setText(n ? `📬 Follow-ups: ${n} due` : "");
    item.toggle(n > 0);
  };
  const open = () => new FollowUpModal(plugin.app, plugin, compute).open();
  item.onclick = open;
  const scheduled = debounce(update, 1000, true);
  plugin.registerEvent(plugin.app.metadataCache.on("resolved", scheduled));
  plugin.registerEvent(plugin.app.metadataCache.on("changed", scheduled));
  plugin.registerInterval(window.setInterval(update, 60 * 60 * 1000)); // a new day can make things due
  plugin.app.workspace.onLayoutReady(update);

  plugin.addCommand({ id: "show-follow-ups", name: "Show application follow-ups", callback: open });

  plugin.settingSections.push((tab) => {
    tab.heading("Follow-up reminders");
    tab.number("Days before a follow-up is due", "For applications marked follow_up: true (and unanswered ones, below).", "followUpDays");
    tab.toggle("Remind about unanswered applications", "Include `applied` applications with no reply after that many days.", "followUpUnanswered", update);
    tab.toggle("Show in status bar", "Shows 'Follow-ups: N due' at the bottom of the window.", "followUpStatusBar", update);
  });
}

class FollowUpModal extends Modal {
  constructor(app: App, private plugin: ClaudeObsidianPlugin, private compute: () => FollowUp[]) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText("Follow-ups");
    this.render();
  }

  private render() {
    const { contentEl } = this;
    contentEl.empty();
    const items = this.compute();
    if (!items.length) {
      contentEl.createEl("p", { text: "Nothing due. 🎉", cls: "co-muted" });
      return;
    }
    const list = contentEl.createDiv("co-fu-list");
    for (const f of items) {
      const row = list.createDiv("co-fu-row");
      const info = row.createDiv("co-fu-info");
      info.createDiv({ text: f.app.company && f.app.role ? `${f.app.company} — ${f.app.role}` : f.app.name, cls: "co-fu-name" });
      info.createDiv({
        text: `${f.reason}${f.daysOverdue > 0 ? ` · ${f.daysOverdue}d overdue` : ""} · ${f.app.status}`,
        cls: "co-muted co-fu-reason",
      });
      const actions = row.createDiv("co-fu-actions");
      button(actions, "Open", async () => {
        const file = fileOf(this.plugin, f.app.path);
        if (file) await this.app.workspace.getLeaf(false).openFile(file);
        this.close();
      });
      button(actions, "Contacted today", () => this.markContacted(f), true);
      button(actions, "Snooze 7d", () => this.snooze(f));
    }
  }

  private async markContacted(f: FollowUp) {
    const file = fileOf(this.plugin, f.app.path);
    if (!file) return;
    const today = todayIso();
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      fm.last_contact = today;
      if (fm.next_step_date && String(fm.next_step_date).slice(0, 10) <= today) fm.next_step_date = null;
    });
    await addTimelineEntry(this.plugin, file, "followed up");
    new Notice(`Logged follow-up for ${f.app.company || f.app.name}.`);
    window.setTimeout(() => this.render(), 300); // let the metadata cache catch up
  }

  private async snooze(f: FollowUp) {
    const file = fileOf(this.plugin, f.app.path);
    if (!file) return;
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      fm.next_step_date = addDays(todayIso(), 7);
      if (!fm.next_step) fm.next_step = "Follow up";
    });
    window.setTimeout(() => this.render(), 300);
  }

  onClose() {
    this.contentEl.empty();
  }
}

function button(parent: HTMLElement, text: string, onClick: () => void, cta = false) {
  const b = parent.createEl("button", { text, cls: cta ? "mod-cta" : "" });
  b.onclick = onClick;
}
