// Pure helpers for the resume bullet bank note.

export interface BankBullet {
  project: string; // project note name ("" for bullets under other headings)
  text: string;
}

/** Bullets in the bank, grouped by "## [[Project]]" headings. */
export function parseBank(content: string): BankBullet[] {
  const out: BankBullet[] = [];
  let project = "";
  for (const line of content.split("\n")) {
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      project = h[1].trim().replace(/^\[\[|\]\]$/g, "").split("|")[0];
      continue;
    }
    const b = line.match(/^\s*[-*]\s+(?!\[[ x]\])(.+)$/);
    if (b && project) out.push({ project, text: b[1].trim() });
  }
  return out;
}

/** Clean AI bullets: strip list markers/quotes, drop empties and near-duplicates, cap the count. */
export function normalizeBullets(raw: unknown, max = 3): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const t = String(item ?? "").replace(/^\s*(?:[-*•]|\d+\.)\s*/, "").replace(/^["“]|["”]$/g, "").trim();
    const key = t.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Adds bullets under "## [[project]]" (created if missing), skipping ones already there. Returns new content and count added. */
export function addToBank(content: string, project: string, bullets: string[], date: string): { content: string; added: number } {
  const have = new Set(parseBank(content).filter((b) => b.project === project).map((b) => b.text.toLowerCase()));
  const fresh = bullets.filter((b) => !have.has(b.toLowerCase()));
  if (!fresh.length) return { content, added: 0 };
  const lines = content.split("\n");
  const heading = `## [[${project}]]`;
  const start = lines.findIndex((l) => l.trim() === heading);
  const newLines = fresh.map((b) => `- ${b}`);
  if (start === -1) {
    const base = content.replace(/\s*$/, "");
    return { content: `${base}${base ? "\n\n" : ""}${heading}\n<!-- added ${date} -->\n${newLines.join("\n")}\n`, added: fresh.length };
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (/^#{1,2}\s/.test(lines[i])) { end = i; break; }
  let at = end;
  while (at > start + 1 && lines[at - 1].trim() === "") at--;
  lines.splice(at, 0, ...newLines);
  return { content: lines.join("\n"), added: fresh.length };
}

export const BANK_HEADER = `---
type: resume-bank
tags: [resume]
---
# Resume bullet bank

Bullets generated from project notes. Edit freely: the picker reads whatever is here.
Placeholders like [X%] mean the notes didn't have the number; fill them in before using.
`;
