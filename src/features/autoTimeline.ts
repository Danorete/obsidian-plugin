import { TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { alreadyLogged, describeChanges, Tracked, tracked } from "../lib/timeline";
import { todayIso } from "../lib/dates";
import { notesOfType } from "../vaultData";
import { addTimelineEntry } from "./jobCommon";

/**
 * #5 — When an application's `status` or `stage` changes (from any source: the property editor,
 * QuickAdd scripts, another plugin), add "- date: status a → b" to its ## Timeline.
 */
export function registerAutoTimeline(plugin: ClaudeObsidianPlugin) {
  const { app } = plugin;
  const snapshot = new Map<string, Tracked>();
  let ready = false;

  const isApplication = (fm: Record<string, unknown> | undefined) => String(fm?.type ?? "").toLowerCase() === "application";

  // Take the baseline once the metadata cache is fully loaded, so startup indexing isn't logged as changes.
  const init = () => {
    if (ready) return;
    for (const n of notesOfType(app, "application")) snapshot.set(n.file.path, tracked(n.fm));
    ready = true;
  };
  app.workspace.onLayoutReady(() => {
    if ((app.metadataCache as unknown as { resolved?: boolean }).resolved !== false) init();
  });
  plugin.registerEvent(app.metadataCache.on("resolved", init));

  plugin.registerEvent(
    app.metadataCache.on("changed", async (file: TFile, _data, cache) => {
      if (!ready || !plugin.settings.autoTimeline) return;
      const fm = cache.frontmatter;
      if (!isApplication(fm)) {
        snapshot.delete(file.path);
        return;
      }
      const next = tracked(fm!);
      const prev = snapshot.get(file.path);
      snapshot.set(file.path, next);
      if (!prev) return; // a brand-new application note — nothing changed yet

      const changes = describeChanges(prev, next);
      if (!changes.length) return;
      const today = todayIso();
      const content = await app.vault.read(file);
      const fresh = changes.filter((c, i) => {
        const value = i === 0 && prev.status !== next.status ? next.status : next.stage;
        return !alreadyLogged(content, today, value);
      });
      if (fresh.length) await addTimelineEntry(plugin, file, fresh.join("; "), today);
    })
  );
  plugin.registerEvent(
    app.vault.on("rename", (f, old) => {
      const v = snapshot.get(old);
      if (v) {
        snapshot.delete(old);
        snapshot.set(f.path, v);
      }
    })
  );
  plugin.registerEvent(app.vault.on("delete", (f) => snapshot.delete(f.path)));

  plugin.settingSections.push((tab) => {
    tab.toggle(
      "Automatic timeline entries",
      "When an application's status or stage changes, add a dated line to its ## Timeline. Skips changes another tool already logged that day.",
      "autoTimeline"
    );
  });
}
