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
export function compWords(slug: string): string[] {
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

export interface GapRow {
  competency: string;
  demand: number; // applications that list it
  stories: number; // stories that cover it
  best: number | null; // highest strength among those stories
  status: "gap" | "weak" | "ok";
}

/**
 * Compares how often each competency is asked for (application `competencies`) with how well
 * the story bank covers it. gap = no story; weak = best story strength < 3 or every story needs details.
 */
export function storyGaps(appCompetencies: unknown[][], stories: StoryRecord[]): GapRow[] {
  const demand = new Map<string, number>();
  for (const comps of appCompetencies) {
    for (const c of new Set(list(comps))) demand.set(c, (demand.get(c) ?? 0) + 1);
  }
  const all = new Set([...demand.keys(), ...stories.flatMap((s) => s.competencies)]);
  const rows: GapRow[] = [];
  for (const c of all) {
    const cover = stories.filter((s) => s.competencies.includes(c));
    const strengths = cover.map((s) => s.strength).filter((x): x is number => x !== null);
    const best = strengths.length ? Math.max(...strengths) : null;
    const status: GapRow["status"] = !cover.length
      ? "gap"
      : (best !== null && best < 3) || cover.every((s) => s.needsDetails)
        ? "weak"
        : "ok";
    rows.push({ competency: c, demand: demand.get(c) ?? 0, stories: cover.length, best, status });
  }
  const order = { gap: 0, weak: 1, ok: 2 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || b.demand - a.demand || a.competency.localeCompare(b.competency));
}

/** Markdown report for the story gap analysis. */
export function gapReportMarkdown(rows: GapRow[], appCount: number, storyCount: number, date: string, inferred = 0): string {
  const icon = { gap: "🔴 gap", weak: "🟡 weak", ok: "🟢 ok" };
  const tagged = rows.some((r) => r.demand > 0);
  const out = [
    `Updated ${date} · ${storyCount} stories · ${appCount} applications`,
    "",
  ];
  if (inferred) out.push(`> [!info] ${inferred} of ${appCount} applications had no \`competencies\` property, so their demand was inferred from the role and job text.`, "");
  if (!tagged) out.push("> [!note] No applications have a `competencies` property yet, so demand is 0 everywhere. Tag a few applications (or use *Score fit* on them) to see real demand.", "");
  const gaps = rows.filter((r) => r.status === "gap" && r.demand > 0);
  if (gaps.length) out.push(`**Write next:** ${gaps.slice(0, 3).map((r) => r.competency).join(", ")}`, "");
  out.push("| Competency | Asked for | Stories | Best strength | Status |", "| --- | ---: | ---: | ---: | --- |");
  for (const r of rows) out.push(`| ${r.competency} | ${r.demand} | ${r.stories} | ${r.best ?? "–"} | ${icon[r.status]} |`);
  return out.join("\n");
}

/** Extra phrases that signal a competency word in job text (role titles are short, so be generous). */
const CUES: Record<string, RegExp> = {
  data: /\bdata\b|analy|sql|excel|tableau|power bi|report/,
  problem: /problem|troubleshoot|root cause/,
  leadership: /\blead|manag|supervis|mentor/,
  teamwork: /team|collaborat|cross-functional/,
  technical: /stakeholder|present|explain|communicat/,
  nontechnical: /stakeholder|non-technical|business user/,
  relationship: /customer|client|relationship|account/,
  service: /customer|client|service|support/,
  ambiguity: /ambigu|fast-paced|dynamic|startup/,
  decision: /decision|judg/,
  multitasking: /multitask|fast-paced|priorit|deadline/,
  procedure: /procedure|complian|policy|regulat|audit|detail/,
  feedback: /feedback|coach/,
  growth: /growth|develop|learn/,
  initiative: /initiative|self-start|proactive|independen/,
  learning: /learn|train|intern|entry/,
};

/**
 * Competencies from `known` suggested by the text: any word of the slug (or a cue for it) appears.
 * Used as a fallback when an application has no `competencies` property.
 */
export function inferCompetencies(known: string[], text: string): string[] {
  const t = text.toLowerCase();
  return [...new Set(known)].filter((c) => compWords(c).some((w) => t.includes(w) || (CUES[w]?.test(t) ?? false)));
}
