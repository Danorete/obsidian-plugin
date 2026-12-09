import { Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, extractJson } from "../llm";
import { STORY_MATCH_SYSTEM } from "../prompts";
import { rankStories, StoryRecord, suggestionsMarkdown, toStory } from "../lib/stories";
import { replaceSection, sectionText } from "../lib/sections";
import { notesOfType } from "../vaultData";

export async function loadStories(plugin: ClaudeObsidianPlugin): Promise<StoryRecord[]> {
  return Promise.all(
    notesOfType(plugin.app, "story").map(async (n) => toStory(n.file.path, n.fm, await plugin.app.vault.cachedRead(n.file)))
  );
}

function isTarget(plugin: ClaudeObsidianPlugin, file: TFile | null): file is TFile {
  if (!file || file.extension !== "md") return false;
  const type = String(plugin.app.metadataCache.getFileCache(file)?.frontmatter?.type ?? "").toLowerCase();
  return type === "application" || type.startsWith("interview") || file.path.toLowerCase().includes("interview prep");
}

/** #8 — Suggest the best STAR stories for the current application or interview-prep note. */
export function registerStoryMatcher(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "suggest-stories",
    name: "Suggest STAR stories for this job",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!isTarget(plugin, file)) return false;
      if (!checking) suggest(plugin, file);
      return true;
    },
  });
}

async function suggest(plugin: ClaudeObsidianPlugin, file: TFile) {
  const notice = new Notice("Matching stories…", 0);
  try {
    const stories = await loadStories(plugin);
    if (!stories.length) throw new Error("No notes with `type: story` found.");
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const content = await plugin.app.vault.read(file);
    const comps: string[] = (Array.isArray(fm.competencies) ? fm.competencies : []).map(String);
    const jobText = [fm.role, fm.company, sectionText(content, "## Job description") || content.slice(0, 6000)].filter(Boolean).join("\n");

    const ranked = rankStories(stories, comps, jobText);
    let picks: { story: StoryRecord; reason: string; opener?: string }[] = ranked.slice(0, 3).map((r) => ({
      story: r.story,
      reason: r.matched.length ? `Matches: ${r.matched.join(", ")}` : "Strong general story",
    }));

    try {
      const listing = ranked
        .map((r, i) => `${i + 1}. ${r.story.name} — competencies: ${r.story.competencies.join(", ")}; strength ${r.story.strength ?? "?"}/5${r.story.needsDetails ? " (needs details)" : ""}${r.story.oneLiner ? `; ${r.story.oneLiner}` : ""}`)
        .join("\n");
      const reply = await askLLM(
        plugin.settings,
        STORY_MATCH_SYSTEM,
        [{ role: "user", content: `JOB:\n${jobText.slice(0, 8000)}\nJob competencies: ${comps.join(", ") || "(not tagged)"}\n\nSTORIES:\n${listing}` }],
        { json: true, maxTokens: 800 }
      );
      const ai = extractJson<{ picks?: { id: number; reason: string; opener?: string }[] }>(reply).picks ?? [];
      const aiPicks = ai
        .map((p) => ({ story: ranked[Number(p.id) - 1]?.story, reason: String(p.reason ?? ""), opener: p.opener ? String(p.opener) : undefined }))
        .filter((p): p is { story: StoryRecord; reason: string; opener: string | undefined } => !!p.story && !!p.reason);
      if (aiPicks.length) picks = aiPicks;
    } catch (e) {
      // AI unavailable (no key, offline…) — keep the local ranking.
      new Notice(`Using keyword matching (AI unavailable: ${e instanceof Error ? e.message : e})`, 6000);
    }

    await plugin.app.vault.process(file, (c) => replaceSection(c, "## Suggested stories", suggestionsMarkdown(picks), "## Timeline"));
    const weak = picks.filter((p) => p.story.needsDetails).length;
    new Notice(`Added ${picks.length} suggested stories${weak ? ` (${weak} need more details)` : ""}.`);
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}
