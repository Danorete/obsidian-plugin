import { App, Modal, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { DupInput, findDuplicateGroups, findDuplicatesOf } from "../lib/duplicates";
import { splitList } from "../settings";
import { notesOfType } from "../vaultData";
import { fileOf } from "./jobCommon";

/** #6 — Warn when a new application note duplicates an existing one, and list all duplicates on demand. */
export function registerDuplicates(plugin: ClaudeObsidianPlugin) {
  const { app } = plugin;
  const known = new Set<string>();
  let ready = false;

  const candidates = (): DupInput[] => {
    const ignore = splitList(plugin.settings.duplicateIgnoreFolders).map((f) => f.replace(/\/+$/, "") + "/");
    return notesOfType(app, "application")
      .filter((n) => !ignore.some((f) => n.file.path.startsWith(f)))
      .map((n) => ({ path: n.file.path, company: String(n.fm.company ?? ""), role: String(n.fm.role ?? "") }));
  };

  const init = () => {
    if (ready) return;
    notesOfType(app, "application").forEach((n) => known.add(n.file.path));
    ready = true;
  };
  app.workspace.onLayoutReady(init);
  plugin.registerEvent(app.metadataCache.on("resolved", init));
  plugin.registerEvent(app.vault.on("rename", (f, old) => known.delete(old) && known.add(f.path)));

  // The first time a note shows up as `type: application` with a company, check it.
  plugin.registerEvent(
    app.metadataCache.on("changed", (file: TFile, _d, cache) => {
      const fm = cache.frontmatter;
      if (!ready || known.has(file.path) || String(fm?.type ?? "").toLowerCase() !== "application" || !fm?.company) return;
      known.add(file.path);
      const me = { path: file.path, company: String(fm.company), role: String(fm.role ?? "") };
      const matches = findDuplicatesOf(me, candidates());
      if (matches.length) warn(plugin, file, matches.map((m) => m.path));
    })
  );

  plugin.addCommand({
    id: "find-duplicate-applications",
    name: "Find duplicate applications",
    callback: () => new DuplicateModal(app, plugin, findDuplicateGroups(candidates())).open(),
  });

  plugin.settingSections.push((tab) => {
    tab.text("Ignore folders for duplicate checks", "Comma-separated, e.g. an archive of known duplicates.", "duplicateIgnoreFolders");
  });
}

function warn(plugin: ClaudeObsidianPlugin, file: TFile, paths: string[]) {
  const frag = createFragment((f) => {
    f.createSpan({ text: `“${file.basename}” may duplicate: ` });
    paths.slice(0, 3).forEach((p, i) => {
      if (i) f.createSpan({ text: ", " });
      const a = f.createEl("a", { text: p.split("/").pop()!.replace(/\.md$/, ""), href: "#" });
      a.onclick = (e) => {
        e.preventDefault();
        const target = fileOf(plugin, p);
        if (target) plugin.app.workspace.getLeaf("tab").openFile(target);
      };
    });
  });
  new Notice(frag, 15000);
}

class DuplicateModal extends Modal {
  constructor(app: App, private plugin: ClaudeObsidianPlugin, private groups: DupInput[][]) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText(`Possible duplicate applications (${this.groups.length})`);
    const { contentEl } = this;
    if (!this.groups.length) {
      contentEl.createEl("p", { text: "No duplicates found. 🎉", cls: "co-muted" });
      return;
    }
    contentEl.createEl("p", {
      text: "Same company and the same or a similar role. Different application cycles (e.g. Fall 2026 vs Summer 2027) aren't counted.",
      cls: "co-muted",
    });
    const list = contentEl.createDiv("co-fu-list");
    for (const group of this.groups) {
      const box = list.createDiv("co-dup-group");
      for (const item of group) {
        const row = box.createDiv("co-dup-row");
        row.createSpan({ text: item.path.replace(/\.md$/, ""), cls: "co-dup-path" });
        const open = row.createEl("button", { text: "Open" });
        open.onclick = () => {
          const f = fileOf(this.plugin, item.path);
          if (f) this.app.workspace.getLeaf("tab").openFile(f);
        };
      }
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}
