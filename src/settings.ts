import { App, PluginSettingTab, Setting } from "obsidian";
import type ClaudeObsidianPlugin from "./main";

export type Provider = "claude" | "ollama";

export interface PluginSettings {
  // AI
  provider: Provider;
  apiKey: string;
  model: string;
  ollamaUrl: string;
  ollamaModel: string;
  maxTokens: number;
  maxTags: number;
  vaultContextNotes: number;
  flashcardFolder: string;
  // Quick log
  logPath: string;
  logDateFormat: string;
  logCategories: string;
  // Code snippets
  snippetExcludedFolders: string;
  snippetMinLines: number;
  // Daily notes carry-forward
  dailyFolder: string;
  dailyDateFormat: string;
  carryHeading: string;
  markCarried: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  provider: "claude",
  apiKey: "",
  model: "claude-sonnet-5-5",
  ollamaUrl: "http://localhost:11434",
  ollamaModel: "llama3.1",
  maxTokens: 2048,
  maxTags: 5,
  vaultContextNotes: 5,
  flashcardFolder: "Flashcards",
  logPath: "Logs/Quick Log.md",
  logDateFormat: "YYYY-MM-DD HH:mm",
  logCategories: "Idea, Task, Study, Note",
  snippetExcludedFolders: "Templates, Archive",
  snippetMinLines: 1,
  dailyFolder: "Daily",
  dailyDateFormat: "YYYY-MM-DD",
  carryHeading: "## Carry-Forward",
  markCarried: false,
};

/** Splits "a, b ,c" into ["a","b","c"]. */
export function splitList(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

type StringKey = { [K in keyof PluginSettings]: PluginSettings[K] extends string ? K : never }[keyof PluginSettings];

export class PluginSettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app, plugin);
  }

  private text(name: string, desc: string, key: StringKey, placeholder = "") {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((t) =>
        t.setPlaceholder(placeholder).setValue(this.plugin.settings[key]).onChange(async (v) => {
          this.plugin.settings[key] = v.trim() as never;
          await this.plugin.saveSettings();
        })
      );
  }

  private number(name: string, desc: string, key: "maxTokens" | "maxTags" | "snippetMinLines") {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((t) =>
        t.setValue(String(this.plugin.settings[key])).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (!isNaN(n) && n > 0) {
            this.plugin.settings[key] = n;
            await this.plugin.saveSettings();
          }
        })
      );
  }

  display(): void {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();

    // ----- AI -----
    new Setting(containerEl).setName("AI").setHeading();
    new Setting(containerEl)
      .setName("Provider")
      .setDesc("Claude API (needs an API key) or Ollama (free, runs locally on your computer, desktop only).")
      .addDropdown((d) =>
        d.addOptions({ claude: "Claude API", ollama: "Ollama (local)" })
          .setValue(s.provider)
          .onChange(async (v) => {
            s.provider = v as Provider;
            await this.plugin.saveSettings();
            this.display();
          })
      );

    if (s.provider === "claude") {
      new Setting(containerEl)
        .setName("Anthropic API key")
        .setDesc("From console.anthropic.com. Stored in this plugin's data.json — don't share or publicly sync that file.")
        .addText((t) => {
          t.inputEl.type = "password";
          t.setPlaceholder("sk-ant-...").setValue(s.apiKey).onChange(async (v) => {
            s.apiKey = v.trim();
            await this.plugin.saveSettings();
          });
        });
      new Setting(containerEl)
        .setName("Model")
        .setDesc("Haiku is cheapest and fastest; Opus is most capable.")
        .addDropdown((d) =>
          d.addOptions({
            "claude-haiku-5-5": "Claude Haiku 5.5",
            "claude-sonnet-5-5": "Claude Sonnet 5.5",
            "claude-opus-5-5": "Claude Opus 5.5",
          })
            .setValue(s.model)
            .onChange(async (v) => {
              s.model = v;
              await this.plugin.saveSettings();
            })
        );
    } else {
      this.text("Ollama URL", "Where Ollama is running.", "ollamaUrl", "http://localhost:11434");
      this.text("Ollama model", "A model you've pulled, e.g. llama3.1, qwen2.5, mistral.", "ollamaModel", "llama3.1");
    }

    this.number("Max response tokens", "Upper limit on reply length.", "maxTokens");
    this.number("Max tags", "Most tags the auto-tagger will add to one note.", "maxTags");
    new Setting(containerEl)
      .setName("Notes used for vault chat")
      .setDesc("When chatting with the whole vault, how many of the most relevant notes to send.")
      .addSlider((sl) =>
        sl.setLimits(1, 15, 1).setValue(s.vaultContextNotes).setDynamicTooltip().onChange(async (v) => {
          s.vaultContextNotes = v;
          await this.plugin.saveSettings();
        })
      );
    this.text("Flashcard folder", "Where generated flashcard / quiz notes are saved.", "flashcardFolder", "Flashcards");

    // ----- Quick log -----
    new Setting(containerEl).setName("Quick log").setHeading();
    this.text("Log file", "Entries are appended here. Created if missing.", "logPath", "Logs/Quick Log.md");
    this.text("Date format", "Moment.js format, e.g. YYYY-MM-DD HH:mm.", "logDateFormat", "YYYY-MM-DD HH:mm");
    this.text("Categories", "Comma-separated.", "logCategories", "Idea, Task, Study");

    // ----- Code snippets -----
    new Setting(containerEl).setName("Code snippet search").setHeading();
    this.text("Excluded folders", "Comma-separated folders to skip.", "snippetExcludedFolders", "Templates, Archive");
    this.number("Minimum lines", "Ignore code blocks shorter than this.", "snippetMinLines");

    // ----- Daily notes -----
    new Setting(containerEl).setName("Daily notes carry-forward").setHeading();
    this.text("Daily notes folder", "Folder holding your daily notes (empty = vault root).", "dailyFolder", "Daily");
    this.text("Filename date format", "Moment.js format of daily note names.", "dailyDateFormat", "YYYY-MM-DD");
    this.text("Target heading", "Carried tasks go under this heading in today's note.", "carryHeading", "## Carry-Forward");
    new Setting(containerEl)
      .setName("Mark carried tasks")
      .setDesc("Change carried tasks in the old note from - [ ] to - [>].")
      .addToggle((t) =>
        t.setValue(s.markCarried).onChange(async (v) => {
          s.markCarried = v;
          await this.plugin.saveSettings();
        })
      );
  }
}
