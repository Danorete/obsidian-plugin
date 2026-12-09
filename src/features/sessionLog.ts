import { App, Modal, moment, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { addLogEntry } from "../lib/sessionLog";

/** Logs work sessions to today's daily note: a one-line Index entry on top, the Detail below. */
export function registerSessionLog(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "log-session-entry",
    name: "Log session entry to today's daily note",
    callback: () => new SessionLogModal(plugin.app, plugin).open(),
  });
}

/** Adds one entry to today's daily note (created if missing) and returns the note. */
export async function writeSessionLog(plugin: ClaudeObsidianPlugin, title: string, detail: string): Promise<TFile> {
  const { app, settings } = plugin;
  const file = await plugin.todayNote();
  const entry = { time: moment().format("HH:mm"), title, detail };
  // vault.process is atomic, so two entries written close together don't overwrite each other.
  await app.vault.process(file, (content) =>
    addLogEntry(content, entry, {
      indexHeading: settings.sessionIndexHeading,
      detailHeading: settings.sessionDetailHeading,
      secrets: [settings.apiKey, settings.githubToken],
    }).content
  );
  return file;
}

class SessionLogModal extends Modal {
  private title = "";
  private detail = "";

  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    this.titleEl.setText("Log session entry");

    let input: HTMLInputElement | null = null;
    new Setting(contentEl)
      .setName("Title")
      .setDesc("One line. It becomes the index entry at the top of today's note.")
      .addText((t) => {
        input = t.inputEl;
        t.setPlaceholder("What did you do?").onChange((v) => (this.title = v));
      });

    new Setting(contentEl)
      .setName("Detail")
      .setDesc("Optional. What was done, what was decided, what is still open.")
      .addTextArea((t) => {
        t.inputEl.rows = 6;
        t.inputEl.addClass("co-log-detail");
        t.onChange((v) => (this.detail = v));
        t.inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            this.submit();
          }
        });
      });

    new Setting(contentEl).addButton((b) => b.setButtonText("Add to daily note").setCta().onClick(() => this.submit()));
    window.setTimeout(() => input?.focus(), 0);
  }

  private async submit() {
    if (!this.title.trim()) {
      new Notice("Add a title first.");
      return;
    }
    try {
      const file = await writeSessionLog(this.plugin, this.title, this.detail);
      new Notice(`Logged to ${file.basename}`);
      this.close();
    } catch (err) {
      this.plugin.showError(err);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
