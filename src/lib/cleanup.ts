// Pure helpers for the lecture-note cleanup feature.

const STOP = new Set("about after also been before being between both could does doing down during each from further have having here into itself just more most other over same should some such than that their them then there these they this those through under until very what when where which while will with would your".split(" "));

/** Distinct lowercase content words (4+ letters, not stop words). Digits count as words too. */
export function contentWords(text: string): Set<string> {
  const words = text.toLowerCase().replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, "$1").match(/[a-z][a-z'-]{3,}|\d+(\.\d+)?/g) ?? [];
  return new Set(words.map((w) => w.replace(/'s$/, "")).filter((w) => !STOP.has(w)));
}

/** Share of the original's content words that survive in the cleaned version (0–1). */
export function wordRetention(original: string, cleaned: string): number {
  const a = contentWords(original);
  if (!a.size) return 1;
  const b = contentWords(cleaned);
  let kept = 0;
  for (const w of a) if (b.has(w) || b.has(w.replace(/s$/, "")) || b.has(w + "s")) kept++;
  return kept / a.size;
}

/** Up to 12 original words that are missing from the cleaned text, longest first (likely terms). */
export function droppedWords(original: string, cleaned: string, limit = 12): string[] {
  const b = contentWords(cleaned);
  return [...contentWords(original)]
    .filter((w) => !b.has(w) && !b.has(w.replace(/s$/, "")) && !b.has(w + "s"))
    .sort((x, y) => y.length - x.length || x.localeCompare(y))
    .slice(0, limit);
}

/** Splits text into chunks of at most `maxChars`, on paragraph, then line, then sentence boundaries. */
export function chunkText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const chunks: string[] = [];
  let cur = "";
  const pieces = text.split(/(\n\s*\n)/).flatMap((p) => (p.length > maxChars ? p.split(/(?<=[.!?\n])\s+/) : [p]));
  for (const p of pieces) {
    if (cur && cur.length + p.length > maxChars) {
      chunks.push(cur.trim());
      cur = "";
    }
    // A single sentence longer than maxChars is hard-split.
    for (let i = 0; i < p.length; i += maxChars) {
      const part = p.slice(i, i + maxChars);
      if (cur.length + part.length > maxChars && cur) {
        chunks.push(cur.trim());
        cur = "";
      }
      cur += part;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks.filter(Boolean);
}

/** Strips a ``` fence the model may wrap its answer in, and any frontmatter it echoed back. */
export function cleanModelOutput(text: string): string {
  let t = text.trim();
  const fence = t.match(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/);
  if (fence) t = fence[1].trim();
  return t.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
}

/** Final note text: original frontmatter + cleaned body, optionally keeping the raw text in a folded callout. */
export function composeCleaned(frontmatter: string, cleaned: string, rawBody: string, keepRaw: boolean): string {
  let out = (frontmatter ? frontmatter.replace(/\n?$/, "\n") : "") + cleaned.trim() + "\n";
  if (keepRaw && rawBody.trim()) {
    const quoted = rawBody.trim().split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");
    out += `\n## Original notes\n\n> [!quote]- Raw text (before cleanup)\n${quoted}\n`;
  }
  return out;
}

/** True if this body was already cleaned by the plugin (has the raw callout). */
export function alreadyCleaned(body: string): boolean {
  return /^> \[!quote\]- Raw text \(before cleanup\)/m.test(body);
}
