// Pure logic for the vault consolidation report: finds notes worth merging, linking or removing.
// It only reports. Nothing is changed or deleted.

export interface BloatNote {
  path: string;
  /** Text to put inside [[ ]]. */
  link: string;
  words: number;
  inlinks: number;
  outlinks: number;
}

export interface BloatReport {
  total: number;
  stubs: BloatNote[];
  orphans: BloatNote[];
  copies: { note: BloatNote; original: BloatNote }[];
}

/**
 * Counts links per note from Obsidian's resolved-links map (source path → target path → count).
 * Links from `ignoreSources` (the report itself) and self-links don't count.
 */
export function countLinks(
  resolved: Record<string, Record<string, number>>,
  ignoreSources: string[] = []
): { inlinks: Map<string, number>; outlinks: Map<string, number> } {
  const ignore = new Set(ignoreSources);
  const inlinks = new Map<string, number>();
  const outlinks = new Map<string, number>();
  for (const src of Object.keys(resolved)) {
    if (ignore.has(src)) continue;
    for (const dest of Object.keys(resolved[src])) {
      if (dest === src) continue;
      outlinks.set(src, (outlinks.get(src) ?? 0) + 1);
      inlinks.set(dest, (inlinks.get(dest) ?? 0) + 1);
    }
  }
  return { inlinks, outlinks };
}

export function findBloat(notes: BloatNote[], minWords = 30): BloatReport {
  const sorted = notes.slice().sort((a, b) => a.path.localeCompare(b.path));
  const byPath = new Map(sorted.map((n) => [n.path, n]));

  const copies: BloatReport["copies"] = [];
  for (const n of sorted) {
    // "Folder/Name 2.md" is a copy only when "Folder/Name.md" exists ("Chapter 2" alone is not).
    const m = n.path.match(/^(.*\S) (\d+)\.md$/);
    const original = m && Number(m[2]) >= 2 ? byPath.get(`${m[1]}.md`) : undefined;
    if (original) copies.push({ note: n, original });
  }

  return {
    total: sorted.length,
    stubs: sorted.filter((n) => n.words < minWords),
    orphans: sorted.filter((n) => n.inlinks === 0 && n.outlinks === 0),
    copies,
  };
}

function section(title: string, lines: string[]): string {
  return `## ${title} (${lines.length})\n${lines.length ? lines.join("\n") : "_None._"}`;
}

export function renderBloatReport(r: BloatReport, stamp: string): string {
  return [
    "# Vault consolidation report",
    `_Updated ${stamp} · ${r.total} notes checked. This note is rewritten on every run._`,
    "Nothing is changed or deleted for you. For each note: merge it into a related note, link it from a folder index note, or leave it.",
    section("Numbered copies", r.copies.map((c) => `- [[${c.note.link}]] — looks like a copy of [[${c.original.link}]]`)),
    section("Very short notes", r.stubs.map((n) => `- [[${n.link}]] — ${n.words} word${n.words === 1 ? "" : "s"}`)),
    section("Notes with no links in or out", r.orphans.map((n) => `- [[${n.link}]]`)),
  ].join("\n\n") + "\n";
}
