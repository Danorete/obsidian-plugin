import { App, PluginSettingTab, Setting } from "obsidian";
import type ClaudeObsidianPlugin from "./main";
import { DEFAULT_GITHUB_TEMPLATE } from "./lib/github";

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
  // Session log
  sessionIndexHeading: string;
  sessionDetailHeading: string;
  // Consolidation report
  consolidationExcludedFolders: string;
  stubWords: number;
  // Project dashboard
  projectsFolder: string;
  projectStatuses: string;
  hideShipped: boolean;
  // GitHub notes
  githubFolder: string;
  githubToken: string;
  githubTemplate: string;
  // Job search
  jobStatsPath: string;
  followUpDays: number;
  followUpStatusBar: boolean;
  followUpUnanswered: boolean;
  autoTimeline: boolean;
  duplicateIgnoreFolders: string;
  applicationsFolder: string;
  storyGapsPath: string;
  cleanupKeepRaw: boolean;
  cleanupMinRetention: number;
  flashcardMode: string;
  gpaAPlus: number;
  bulletBankPath: string;
  readmeFolder: string;
  staleTaskDays: number;
  staleTaskIgnore: string;
  inboxFolder: string;
  inboxIgnore: string;
  propertySchema: string;
  weeklyFolder: string;
  weeklyFormat: string;
  linkedinFolder: string;
  linkedinAbout: string;
  // @@fields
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
  sessionIndexHeading: "## Index",
  sessionDetailHeading: "## Detail",
  consolidationExcludedFolders: "Templates, Archive",
  stubWords: 30,
  projectsFolder: "Projects",
  projectStatuses: "Active, Blocked, Shipped",
  hideShipped: false,
  githubFolder: "GitHub",
  githubToken: "",
  githubTemplate: DEFAULT_GITHUB_TEMPLATE,
  jobStatsPath: "Dashboards/Job Search Analytics.md",
  followUpDays: 14,
  followUpStatusBar: true,
  followUpUnanswered: true,
  autoTimeline: true,
  duplicateIgnoreFolders: "06 Archive",
  applicationsFolder: "04 Job Search/Applications",
  storyGapsPath: "Dashboards/Story Gaps.md",
  cleanupKeepRaw: true,
  cleanupMinRetention: 85,
  flashcardMode: "inline",
  gpaAPlus: 4.0,
  bulletBankPath: "04 Job Search/Resume Bullet Bank.md",
  readmeFolder: "",
  staleTaskDays: 14,
  staleTaskIgnore: "Templates",
  inboxFolder: "00 Inbox",
  inboxIgnore: "Refresh log",
  propertySchema: "",
  weeklyFolder: "01 Daily/Weekly",
  weeklyFormat: "gggg-[W]ww",
  linkedinFolder: "LinkedIn Drafts",
  linkedinAbout: "",
  // @@defaults
};

/** Splits "a, b ,c" into ["a","b","c"]. */
export function splitList(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

type KeysOfType<T> = { [K in keyof PluginSettings]: PluginSettings[K] extends T ? K : never }[keyof PluginSettings];
type StringKey = KeysOfType<string>;
type NumberKey = KeysOfType<number>;
type BoolKey = KeysOfType<boolean>;

/** A function that adds one feature's section to the settings tab. */
export type SettingsSection = (tab: PluginSettingsTab) => void;

export class PluginSettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app, plugin);
  }

  heading(name: string) {
    new Setting(this.containerEl).setName(name).setHeading();
  }

  text(name: string, desc: string, key: StringKey, placeholder = "") {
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

  number(name: string, desc: string, key: NumberKey) {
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

  toggle(name: string, desc: string, key: BoolKey, onChange?: () => void) {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addToggle((t) =>
        t.setValue(this.plugin.settings[key]).onChange(async (v) => {
          this.plugin.settings[key] = v;
          await this.plugin.saveSettings();
          onChange?.();
        })
      );
  }

  dropdown(name: string, desc: string, key: StringKey, options: Record<string, string>) {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addDropdown((d) =>
        d.addOptions(options).setValue(this.plugin.settings[key]).onChange(async (v) => {
          this.plugin.settings[key] = v as never;
          await this.plugin.saveSettings();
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
    this.dropdown("Flashcards go…", "Inline adds a '## Flashcards' section (tagged #flashcards/<class>) to the note itself, so Spaced Repetition picks it up as a per-class deck.", "flashcardMode", { inline: "Inline, in the note", separate: "In a separate note" });
    this.text("Flashcard folder", "Where separate flashcard / quiz notes are saved.", "flashcardFolder", "Flashcards");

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

    // ----- Session log -----
    new Setting(containerEl).setName("Session log").setHeading();
    this.text(
      "Index heading",
      "In today's daily note (folder and format above). One line per logged session goes here, at the top of the note.",
      "sessionIndexHeading",
      "## Index"
    );
    this.text("Detail heading", "The full entry goes under this heading, at the end of the note.", "sessionDetailHeading", "## Detail");

    // ----- Consolidation report -----
    new Setting(containerEl).setName("Consolidation report").setHeading();
    this.text(
      "Excluded folders",
      "Comma-separated folders the report skips. The daily notes folder is always skipped.",
      "consolidationExcludedFolders",
      "Templates, Archive"
    );
    this.number("Very short note", "Notes with fewer words than this are listed as very short.", "stubWords");

    // ----- Project dashboard -----
    new Setting(containerEl).setName("Project dashboard").setHeading();
    this.text("Projects folder", "Notes in this folder (and subfolders) are shown as projects.", "projectsFolder", "Projects");
    this.text(
      "Status groups",
      "Comma-separated, in display order. Matches the `status` property (case-insensitive). The last one is treated as 'done'.",
      "projectStatuses",
      "Active, Blocked, Shipped"
    );
    new Setting(containerEl)
      .setName("Hide finished projects")
      .setDesc("Hide the last status group (e.g. Shipped).")
      .addToggle((t) =>
        t.setValue(s.hideShipped).onChange(async (v) => {
          s.hideShipped = v;
          await this.plugin.saveSettings();
          this.plugin.refreshDashboards();
        })
      );

    // ----- GitHub notes -----
    new Setting(containerEl).setName("GitHub notes").setHeading();
    this.text("Destination folder", "Where imported repo / PR / issue notes are created.", "githubFolder", "GitHub");
    new Setting(containerEl)
      .setName("GitHub personal access token")
      .setDesc("Optional. Needed for private repos and raises the rate limit from 60 to 5,000 requests/hour. A fine-grained, read-only token is enough. Stored in data.json.")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder("github_pat_...").setValue(s.githubToken).onChange(async (v) => {
          s.githubToken = v.trim();
          await this.plugin.saveSettings();
        });
      });
    new Setting(containerEl)
      .setName("Note template")
      .setDesc(
        "Placeholders: {{title}} {{url}} {{repo}} {{type}} {{status}} {{created}} {{imported}} {{author}} {{labels}} {{details}} {{description}}"
      )
      .addTextArea((t) => {
        t.inputEl.rows = 12;
        t.inputEl.addClass("co-template");
        t.setValue(s.githubTemplate).onChange(async (v) => {
          s.githubTemplate = v;
          await this.plugin.saveSettings();
        });
      })
      .addExtraButton((b) =>
        b.setIcon("rotate-ccw").setTooltip("Reset to default").onClick(async () => {
          s.githubTemplate = DEFAULT_GITHUB_TEMPLATE;
          await this.plugin.saveSettings();
          this.display();
        })
      );

    // Feature sections registered by modules.
    for (const section of this.plugin.settingSections) section(this);
  }
}
