import { Notice } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { gapReportMarkdown, inferCompetencies, storyGaps } from "../lib/stories";
import { sectionText } from "../lib/sections";
import { todayIso } from "../lib/dates";
import { notesOfType } from "../vaultData";
import { loadStories } from "./storyMatcher";

/** #9 — Which competencies do jobs keep asking for that the story bank can't answer well? */
export function registerStoryGaps(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "story-gap-report",
    name: "Story gap report",
    callback: () => report(plugin),
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Story gap report");
    tab.text("Report note", "Where 'Story gap report' writes (overwritten each time).", "storyGapsPath");
  });
}

async function report(plugin: ClaudeObsidianPlugin) {
  try {
    const stories = await loadStories(plugin);
    const known = [...new Set(stories.flatMap((s) => s.competencies))];
    const apps = notesOfType(plugin.app, "application");
    let inferred = 0;
    const demand: unknown[][] = [];
    for (const { file, fm } of apps) {
      const tagged = Array.isArray(fm.competencies) ? fm.competencies : fm.competencies ? [fm.competencies] : [];
      if (tagged.length) {
        demand.push(tagged);
        continue;
      }
      const content = await plugin.app.vault.cachedRead(file);
      const text = [fm.role, sectionText(content, "## Job description") || content].filter(Boolean).join("\n");
      const found = inferCompetencies(known, text);
      if (found.length) inferred++;
      demand.push(found);
    }
    const md = gapReportMarkdown(storyGaps(demand, stories), apps.length, stories.length, todayIso(), inferred);
    await plugin.writeNote(plugin.settings.storyGapsPath || "Dashboards/Story Gaps.md", md);
    new Notice("Story gap report updated.");
  } catch (e) {
    plugin.showError(e);
  }
}
