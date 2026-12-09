import { moment, normalizePath, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { splitList } from "../settings";
import { BloatNote, countLinks, findBloat, renderBloatReport } from "../lib/bloat";

const REPORT_PATH = "Vault Consolidation Report.md";

/** Lists notes worth merging, linking or removing. The report is one note, rewritten in place on every run. */
export function registerConsolidation(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "vault-consolidation-report",
    name: "Vault consolidation report (find notes to merge or link)",
    callback: () => runReport(plugin),
  });
}

async function runReport(plugin: ClaudeObsidianPlugin) {
  const { app, settings } = plugin;
  const notice = new Notice("Checking the vault…", 0);
  try {
    // Daily notes are short and unlinked by design, so they are always skipped.
    const skipped = [...splitList(settings.consolidationExcludedFolders), settings.dailyFolder]
      .filter(Boolean)
      .map((f) => normalizePath(f) + "/");
    const included = (f: TFile) => f.path !== REPORT_PATH && !skipped.some((prefix) => f.path.startsWith(prefix));

    // Links from the report itself are ignored, or every listed note would stop being an orphan on the next run.
    const { inlinks, outlinks } = countLinks(app.metadataCache.resolvedLinks, [REPORT_PATH]);

    const notes: BloatNote[] = [];
    for (const f of app.vault.getMarkdownFiles()) {
      if (!included(f)) continue;
      const body = (await app.vault.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n/, "");
      notes.push({
        path: f.path,
        link: app.metadataCache.fileToLinktext(f, REPORT_PATH, true),
        words: (body.match(/\S+/g) ?? []).length,
        inlinks: inlinks.get(f.path) ?? 0,
        outlinks: outlinks.get(f.path) ?? 0,
      });
    }

    const report = findBloat(notes, settings.stubWords);
    const markdown = renderBloatReport(report, moment().format("YYYY-MM-DD HH:mm"));

    const existing = app.vault.getAbstractFileByPath(REPORT_PATH);
    const file = existing instanceof TFile ? existing : await app.vault.create(REPORT_PATH, markdown);
    if (existing instanceof TFile) await app.vault.process(file, () => markdown);
    await app.workspace.getLeaf(false).openFile(file);

    const found = report.copies.length + report.stubs.length + report.orphans.length;
    new Notice(found ? `Consolidation report: ${found} item${found === 1 ? "" : "s"} to review.` : "Nothing to consolidate.");
  } catch (err) {
    plugin.showError(err);
  } finally {
    notice.hide();
  }
}
