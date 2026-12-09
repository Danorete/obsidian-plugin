import { App, Modal, Notice, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { checkNote, DEFAULT_SCHEMA, Issue, parseSchema, Schema } from "../lib/propertyCheck";

/** #19 — Check frontmatter against per-type rules and fix the obvious problems in one click. */
export function registerPropertyChecker(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "check-properties",
    name: "Check note properties",
    callback: () => {
      try {
        const schema = currentSchema(plugin);
        const issues = scan(plugin.app, schema);
        if (!issues.length) return new Notice("All properties look good.");
        new IssuesModal(plugin.app, plugin, issues, schema).open();
      } catch (e) {
        plugin.showError(e);
      }
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Property checker");
    const desc = "Per type: required, enums, dates, numbers [min,max], requiredWhen. Leave empty for the built-in rules (shown as the placeholder).";
    const s = new Setting(tab.containerEl).setName("Rules (JSON)").setDesc(desc);
    s.addTextArea((t) => {
      t.inputEl.rows = 10;
      t.inputEl.addClass("co-schema-input");
      t.setPlaceholder(JSON.stringify(DEFAULT_SCHEMA, null, 2)).setValue(plugin.settings.propertySchema);
      t.onChange(async (v) => {
        try {
          if (v.trim()) parseSchema(v);
          s.descEl.removeClass("co-warn");
          s.setDesc(desc);
          plugin.settings.propertySchema = v;
          await plugin.saveSettings();
        } catch (e) {
          s.descEl.addClass("co-warn");
          s.setDesc(`Not saved: ${e instanceof Error ? e.message : e}`);
        }
      });
    });
  });
}

function currentSchema(plugin: ClaudeObsidianPlugin): Schema {
  return plugin.settings.propertySchema.trim() ? parseSchema(plugin.settings.propertySchema) : DEFAULT_SCHEMA;
}

function scan(app: App, schema: Schema): Issue[] {
  const issues: Issue[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    if (/^templates\//i.test(file.path)) continue;
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm) issues.push(...checkNote(file.path, fm, schema));
  }
  return issues.sort((a, b) => a.type.localeCompare(b.type) || a.key.localeCompare(b.key) || a.path.localeCompare(b.path));
}

async function setValue(app: App, path: string, key: string, value: unknown) {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) throw new Error(`${path} no longer exists.`);
  await app.fileManager.processFrontMatter(file, (fm) => {
    fm[key] = value;
  });
}

class IssuesModal extends Modal {
  constructor(app: App, private plugin: ClaudeObsidianPlugin, private issues: Issue[], private schema: Schema) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("co-wide-modal");
    this.render();
  }

  private render() {
    const el = this.contentEl;
    el.empty();
    this.titleEl.setText(`Property check · ${this.issues.length} issue${this.issues.length === 1 ? "" : "s"}`);
    if (!this.issues.length) {
      el.createEl("p", { text: "All fixed." });
      return;
    }
    const fixable = this.issues.filter((i) => i.fix !== undefined);
    if (fixable.length) {
      const b = el.createEl("button", { text: `Fix ${fixable.length} obvious one${fixable.length === 1 ? "" : "s"}`, cls: "mod-cta" });
      b.onclick = async () => {
        for (const i of fixable) await this.apply(i, i.fix, false);
        this.render();
      };
    }

    // Group: "application · status · not allowed (12)"
    const groups = new Map<string, Issue[]>();
    for (const i of this.issues) {
      const k = `${i.type} · ${i.key} · ${i.problem}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(i);
    }
    for (const [label, list] of groups) {
      const det = el.createEl("details", { cls: "co-issue-group" });
      det.createEl("summary", { text: `${label} (${list.length}) — ${list[0].detail}` });
      for (const i of list.slice(0, 200)) {
        const row = det.createDiv({ cls: "co-issue-row" });
        const a = row.createEl("a", { text: i.path.split("/").pop()!.replace(/\.md$/, ""), cls: "internal-link" });
        a.onclick = () => this.app.workspace.openLinkText(i.path, "", "tab");
        if (i.problem !== "missing") row.createSpan({ text: ` ${i.key}: ${JSON.stringify(i.value)}`, cls: "co-muted" });
        const allowed = this.schema[i.type]?.enums?.[i.key];
        if (i.fix !== undefined) {
          row.createEl("button", { text: `→ ${i.fix}` }).onclick = () => this.apply(i, i.fix, true);
        } else if (allowed) {
          const sel = row.createEl("select", { cls: "dropdown" });
          sel.createEl("option", { text: "choose…", value: "" });
          for (const v of allowed) sel.createEl("option", { text: v, value: v });
          sel.onchange = () => sel.value && this.apply(i, sel.value, true);
        }
      }
      if (list.length > 200) det.createDiv({ cls: "co-muted", text: `…and ${list.length - 200} more` });
    }
  }

  private async apply(issue: Issue, value: unknown, rerender: boolean) {
    try {
      await setValue(this.app, issue.path, issue.key, value);
      this.issues = this.issues.filter((x) => x !== issue);
    } catch (e) {
      this.plugin.showError(e);
    }
    if (rerender) this.render();
  }

  onClose() {
    this.contentEl.empty();
  }
}
