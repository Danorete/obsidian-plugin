import { App, Modal, moment, normalizePath, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { splitList } from "../settings";

/** #3 — Append a timestamped entry to a log file from anywhere. */
export function registerQuickLog(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "quick-log",
    name: "Quick log entry",
    callback: () => new QuickLogModal(plugin.app, plugin).open(),
  });
}

class QuickLogModal extends Modal {
  private category: string;
  private entry = "";

  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app);
    this.category = splitList(plugin.settings.logCategories)[0] ?? "";
  }

  onOpen() {
    const { contentEl } = this;
    this.titleEl.setText("Quick log");
    const categories = splitList(this.plugin.settings.logCategories);

    if (categories.length) {
      new Setting(contentEl).setName("Category").addDropdown((d) => {
        categories.forEach((c) => d.addOption(c, c));
        d.setValue(this.category).onChange((v) => (this.category = v));
      });
    }

    let input: HTMLInputElement | null = null;
    new Setting(contentEl).setName("Entry").addText((t) => {
      input = t.inputEl;
      t.inputEl.style.width = "100%";
      t.setPlaceholder("What happened?").onChange((v) => (this.entry = v));
      t.inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          this.submit();
        }
      });
    });

    new Setting(contentEl).addButton((b) => b.setButtonText("Add").setCta().onClick(() => this.submit()));
    window.setTimeout(() => input?.focus(), 0);
  }

  private async submit() {
    const text = this.entry.trim();
    if (!text) return;
    const { logPath, logDateFormat } = this.plugin.settings;
    const stamp = moment().format(logDateFormat || "YYYY-MM-DD HH:mm");
    const cat = this.category ? `[${this.category}] ` : "";
    const line = `- ${stamp} | ${cat}${text}\n`;

    try {
      const path = normalizePath(logPath.endsWith(".md") ? logPath : `${logPath}.md`);
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) {
        const content = await this.app.vault.read(existing);
        await this.app.vault.append(existing, content === "" || content.endsWith("\n") ? line : "\n" + line);
      } else {
        const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
        if (folder) await this.plugin.ensureFolder(folder);
        await this.app.vault.create(path, line);
      }
      new Notice(`Logged to ${path}`);
      this.close();
    } catch (err) {
      this.plugin.showError(err);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
