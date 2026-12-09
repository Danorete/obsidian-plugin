// Pure helpers for choosing what the chat sends to the model.

export interface ContextPart {
  title: string;
  text: string;
}

export const TRUNCATED = "\n…[truncated]";

/**
 * Fits notes into a character budget. Every note gets an equal share; what short notes
 * don't use goes to the longer ones. No note is dropped.
 */
export function packContext(parts: ContextPart[], budget: number): ContextPart[] {
  const order = parts.map((_, i) => i).sort((a, b) => parts[a].text.length - parts[b].text.length);
  const out = parts.slice();
  let remaining = budget;
  order.forEach((idx, n) => {
    const share = Math.max(0, Math.floor(remaining / (order.length - n)));
    const { title, text } = parts[idx];
    const take = Math.min(text.length, share);
    remaining -= take;
    out[idx] = take < text.length ? { title, text: text.slice(0, take) + TRUNCATED } : { title, text };
  });
  return out;
}

const STOPWORDS = new Set(
  "the and for are but not you all any can had her was one our out has have what when where which who why how this that with from they them their there about into over does did your more some than then also just like make".split(" ")
);

/** Search words of a question: lowercase, longer than two letters, no filler words. */
export function questionTerms(question: string): string[] {
  return question.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

function countTerms(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const t of terms) score += lower.split(t).length - 1;
  return score;
}

/**
 * Index first, detail second: given the index lines of each daily note, returns the names of the
 * notes whose index matches the question best. Only those are then read in full.
 */
export function pickDeepDives(days: { name: string; lines: string[] }[], terms: string[], limit: number): string[] {
  return days
    .map((d, i) => ({ name: d.name, i, score: countTerms(d.lines.join("\n"), terms) }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((d) => d.name);
}
