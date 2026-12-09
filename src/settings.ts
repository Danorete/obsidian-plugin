import { App, PluginSettingTab, Setting } from "obsidian";
import type ClaudeAssistantPlugin from "./main";

export interface ClaudeSettings {
  apiKey: string;
  model: string;
  maxTokens: number;
  vaultContextNotes: number; // how many notes to include when chatting with the whole vault
  flashcardFolder: string;
}

export const DEFAULT_SETTINGS: ClaudeSettings = {
  apiKey: "",
  model: "claude-sonnet-5-5",
  maxTokens: 2048,
  vaultContextNotes: 5,
  flashcardFolder: "Flashcards",
};

export class ClaudeSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ClaudeAssistantPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Anthropic API key")
      .setDesc("Get one at console.anthropic.com. It is stored in this vault's plugin data (data.json), so don't sync that file anywhere public.")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder("sk-ant-...")
          .setValue(this.plugin.settings.apiKey)
          .onChange(async (v) => {
            this.plugin.settings.apiKey = v.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName("Model")
      .setDesc("Haiku is cheapest and fastest; Opus is most capable.")
      .addDropdown((d) =>
        d
          .addOptions({
            "claude-haiku-5-5": "Claude Haiku 5.5",
            "claude-sonnet-5-5": "Claude Sonnet 5.5",
            "claude-opus-5-5": "Claude Opus 5.5",
          })
          .setValue(this.plugin.settings.model)
          .onChange(async (v) => {
            this.plugin.settings.model = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Max response tokens")
      .addText((t) =>
        t.setValue(String(this.plugin.settings.maxTokens)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (!isNaN(n) && n > 0) {
            this.plugin.settings.maxTokens = n;
            await this.plugin.saveSettings();
          }
        })
      );

    new Setting(containerEl)
      .setName("Notes used for vault chat")
      .setDesc("When chatting with the whole vault, how many of the most relevant notes to send.")
      .addSlider((s) =>
        s.setLimits(1, 15, 1)
          .setValue(this.plugin.settings.vaultContextNotes)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.vaultContextNotes = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Flashcard folder")
      .setDesc("Where generated flashcard / quiz notes are saved.")
      .addText((t) =>
        t.setValue(this.plugin.settings.flashcardFolder).onChange(async (v) => {
          this.plugin.settings.flashcardFolder = v.trim() || "Flashcards";
          await this.plugin.saveSettings();
        })
      );
  }
}
