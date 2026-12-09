import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile, TFolder } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { applyAction, FmAction, LIST_KEYS, parseValue } from "../lib/frontmatter";

/** #4 — Add/set, rename or delete a frontmatter property across every note in a folder. */
export function registerFrontmatterBatch(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "batch-update-frontmatter",
    name: "Batch update frontmatter in a folder",
    callback: () =>
      new FolderPicker(plugin.app, (folder) => new BatchModal(plugin.app, plugin, folder).open()).open(),
  });
}

export class FolderPicker extends FuzzySuggestModal<TFolder> {
  constructor(app: App, private onPick: (f: TFolder) => void) {
    super(app);
    this.setPlaceholder("Pick a folder");
  }
  getItems() {
    return this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder);
  }
  getItemText(f: TFolder) {
    return f.isRoot() ? "/ (whole vault)" : f.path;
  }
  onChooseItem(f: TFolder) {
    this.onPick(f);
  }
}

type Kind = FmAction["kind"];

class BatchModal extends Modal {
  private kind: Kind = "set";
  private key = "";
  private value = "";
  private newKey = "";
  private overwrite = false;
  private recursive = true;
  private previewEl!: HTMLElement;
  private confirmBtn!: HTMLButtonElement;
  private dynamicEl!: HTMLElement;

  constructor(app: App, private plugin: ClaudeObsidianPlugin, private folder: TFolder) {
    super(app);
  }

  private files(): TFile[] {
    const prefix = this.folder.isRoot() ? "" : this.folder.path + "/";
    return this.app.vault.getMarkdownFiles().filter((f) => {
      if (!f.path.startsWith(prefix)) return false;
      return this.recursive || f.parent === this.folder;
    });
  }

  private action(): FmAction | null {
    const key = this.key.trim();
    if (!key) return null;
    if (this.kind === "delete") return { kind: "delete", key };
    if (this.kind === "rename") {
      const newKey = this.newKey.trim();
      return newKey ? { kind: "rename", key, newKey, overwrite: this.overwrite } : null;
    }
    return { kind: "set", key, value: parseValue(this.value, LIST_KEYS.has(key)), overwrite: this.overwrite };
  }

  /** Dry run against the metadata cache (a copy — nothing is written). */
  private matching(): TFile[] {
    const a = this.action();
    if (!a) return [];
    return this.files().filter((f) => {
      const fm = this.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
      return applyAction(JSON.parse(JSON.stringify(fm)), a);
    });
  }

  private refresh() {
    const count = this.matching().length;
    const where = this.folder.isRoot() ? "the whole vault" : `${this.folder.path}/`;
    this.previewEl.setText(
      this.action()
        ? `Will update ${count} of ${this.files().length} notes in ${where}.`
        : "Fill in the fields to see how many notes will change."
    );
    this.confirmBtn.disabled = count === 0;
  }

  onOpen() {
    const { contentEl } = this;
    this.titleEl.setText(`Batch update frontmatter — ${this.folder.isRoot() ? "/" : this.folder.path}`);

    new Setting(contentEl).setName("Action").addDropdown((d) =>
      d.addOptions({ set: "Add / set property", rename: "Rename property", delete: "Delete property" })
        .setValue(this.kind)
        .onChange((v) => {
          this.kind = v as Kind;
          this.renderDynamic();
          this.refresh();
        })
    );
    new Setting(contentEl).setName("Property key").addText((t) =>
      t.setPlaceholder("status").onChange((v) => {
        this.key = v;
        this.refresh();
      })
    );
    this.dynamicEl = contentEl.createDiv();
    new Setting(contentEl).setName("Include subfolders").addToggle((t) =>
      t.setValue(this.recursive).onChange((v) => {
        this.recursive = v;
        this.refresh();
      })
    );

    this.previewEl = contentEl.createEl("p", { cls: "co-preview-count" });
    new Setting(contentEl).addButton((b) => {
      this.confirmBtn = b.buttonEl;
      b.setButtonText("Confirm").setCta().onClick(() => this.run());
    });

    this.renderDynamic();
    this.refresh();
  }

  private renderDynamic() {
    const el = this.dynamicEl;
    el.empty();
    if (this.kind === "set") {
      new Setting(el)
        .setName("Value")
        .setDesc("true/false and numbers are typed automatically. Use [a, b] for a list. For tags/aliases, commas make a list.")
        .addText((t) =>
          t.setValue(this.value).onChange((v) => {
            this.value = v;
            this.refresh();
          })
        );
    }
    if (this.kind === "rename") {
      new Setting(el).setName("New key").addText((t) =>
        t.setValue(this.newKey).onChange((v) => {
          this.newKey = v;
          this.refresh();
        })
      );
    }
    if (this.kind !== "delete") {
      new Setting(el)
        .setName("Overwrite existing")
        .setDesc(
          this.kind === "set"
            ? "Off: notes that already have this property are skipped. List properties (like tags) always get new items merged in."
            : "Off: notes that already have the new key are skipped."
        )
        .addToggle((t) =>
          t.setValue(this.overwrite).onChange((v) => {
            this.overwrite = v;
            this.refresh();
          })
        );
    }
  }

  private async run() {
    const a = this.action();
    if (!a) return;
    const targets = this.matching();
    this.confirmBtn.disabled = true;
    let changed = 0;
    let failed = 0;
    for (const f of targets) {
      try {
        await this.app.fileManager.processFrontMatter(f, (fm) => {
          if (applyAction(fm, a)) changed++;
        });
      } catch (err) {
        failed++;
        console.error("[Claude-Obsidian] frontmatter update failed for", f.path, err);
      }
    }
    new Notice(`Updated ${changed} note(s).${failed ? ` ${failed} failed — see console.` : ""}`);
    this.close();
  }

  onClose() {
    this.contentEl.empty();
  }
}
