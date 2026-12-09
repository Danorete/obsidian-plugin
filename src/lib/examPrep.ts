import { deckSlug } from "./flashcards";

// Pure helpers for the exam prep pack.

export interface StudySource {
  title: string;
  path: string;
  date?: string;
  text: string;
}

/** The note name a link-ish property points to: "[[Folder/Name|alias]]" → "name" (lowercase). */
export function linkTarget(value: unknown): string {
  const v = Array.isArray(value) ? value[0] : value;
  return String(v ?? "")
    .trim()
    .replace(/^"|"$/g, "")
    .replace(/^\[\[|\]\]$/g, "")
    .split("|")[0]
    .split("#")[0]
    .split("/")
    .pop()!
    .replace(/\.md$/, "")
    .trim()
    .toLowerCase();
}

/**
 * Joins sources into one prompt, oldest first, fitting `budget` characters. When over budget each
 * source gets an equal share (unused share from short sources is passed on to longer ones).
 */
export function buildStudyInput(sources: StudySource[], budget: number): { text: string; truncated: number } {
  const sorted = [...sources].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.title.localeCompare(b.title));
  const header = (s: StudySource) => `### ${s.title}${s.date ? ` (${s.date})` : ""}\n`;
  const total = sorted.reduce((n, s) => n + header(s).length + s.text.length + 2, 0);
  if (total <= budget) return { text: sorted.map((s) => header(s) + s.text.trim()).join("\n\n"), truncated: 0 };

  // Water-filling: shortest sources first each take min(len, fair share); leftovers flow to longer ones.
  const lens = sorted.map((s) => s.text.trim().length);
  const alloc = new Array<number>(sorted.length).fill(0);
  let left = Math.max(0, budget - sorted.reduce((n, s) => n + header(s).length + 2, 0));
  const order = lens.map((_, i) => i).sort((x, y) => lens[x] - lens[y]);
  order.forEach((i, k) => {
    alloc[i] = Math.min(lens[i], Math.floor(left / (order.length - k)));
    left -= alloc[i];
  });
  let truncated = 0;
  const text = sorted
    .map((s, i) => {
      const body = s.text.trim();
      if (alloc[i] >= body.length) return header(s) + body;
      truncated++;
      return header(s) + body.slice(0, Math.max(0, alloc[i])) + "\n[…truncated]";
    })
    .join("\n\n");
  return { text, truncated };
}

/** The saved study guide note. */
export function examNoteMarkdown(className: string, guide: string, sources: StudySource[], date: string, truncated = 0): string {
  const fm = ["---", "type: exam-prep", `class: "[[${className}]]"`, `created: ${date}`, `tags: [exam-prep, flashcards/${deckSlug(className)}]`, "---", ""].join("\n");
  const src = `> [!info] Built from ${sources.length} note${sources.length === 1 ? "" : "s"}: ${sources.map((s) => `[[${s.title}]]`).join(", ")}` +
    (truncated ? `\n> ${truncated} long note${truncated === 1 ? " was" : "s were"} shortened to fit.` : "");
  return `${fm}# Exam prep — ${className}\n\n${src}\n\n${guide.trim()}\n`;
}
