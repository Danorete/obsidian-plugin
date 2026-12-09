// Pure logic for STAR stories: parsing, local ranking and gap reports.

export interface StoryRecord {
  path: string;
  name: string;
  competencies: string[];
  primary: string;
  strength: number | null;
  needsDetails: boolean;
  oneLiner: string;
}

const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);

export function toStory(path: string, fm: Record<string, unknown>, content = ""): StoryRecord {
  const strength = Number(fm.strength);
  const primary = String(fm.primary_competency ?? "").trim().toLowerCase();
  const comps = list(fm.competencies);
  if (primary && !comps.includes(primary)) comps.unshift(primary);
  const one = content.match(/\*\*One-liner:\*\*\s*(.+)/);
  return {
    path,
    name: path.split("/").pop()!.replace(/\.md$/, ""),
    competencies: comps,
    primary,
    strength: isNaN(strength) || fm.strength === null || fm.strength === "" ? null : strength,
    needsDetails: fm.needs_details === true || String(fm.needs_details).toLowerCase() === "true",
    oneLiner: one ? one[1].trim() : "",
  };
}

/** Words of a competency slug, e.g. "ambiguity-decisions" → ["ambiguity", "decision"]. */
function compWords(slug: string): string[] {
  return slug.split(/[-_\s]+/).map((w) => w.replace(/s$/, "")).filter((w) => w.length > 3);
}

export interface RankedStory {
  story: StoryRecord;
  score: number;
  matched: string[];
}

/**
 * Scores stories against a job: +3 per competency the job lists, +1 per competency whose words
 * appear in the job text, plus up to +1 for strength. Stories with no match score only on strength.
 */
export function rankStories(stories: StoryRecord[], jobCompetencies: string[], jobText: string): RankedStory[] {
  const want = new Set(jobCompetencies.map((c) => c.toLowerCase()));
  const text = jobText.toLowerCase();
  return stories
    .map((story) => {
      const matched = new Set<string>();
      let score = 0;
      for (const c of story.competencies) {
        if (want.has(c)) {
          score += 3;
          matched.add(c);
        } else if (compWords(c).some((w) => text.includes(w))) {
          score += 1;
          matched.add(c);
        }
      }
      score += (story.strength ?? 2) / 5;
      return { story, score: Math.round(score * 100) / 100, matched: [...matched] };
    })
    .sort((a, b) => b.score - a.score || a.story.name.localeCompare(b.story.name));
}

/** Markdown for a "## Suggested stories" section. */
export function suggestionsMarkdown(items: { story: StoryRecord; reason: string; opener?: string }[]): string {
  return items
    .map(({ story, reason, opener }) => {
      const flags = [`strength ${story.strength ?? "?"}/5`, story.needsDetails ? "⚠️ needs details" : ""].filter(Boolean).join(" · ");
      const lines = [`- [[${story.name}]] — ${flags}`, `  - ${reason}`];
      if (opener) lines.push(`  - *Open with:* "${opener}"`);
      return lines.join("\n");
    })
    .join("\n");
}
