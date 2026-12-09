// Pure helpers for reading and editing "## Heading" sections of a Markdown note.

interface Bounds {
  start: number; // index of the heading line
  end: number; // index of the first line after the section
}

function headingLevel(h: string): number {
  return (h.trim().match(/^#+/) ?? ["##"])[0].length;
}

function findSection(lines: string[], heading: string): Bounds | null {
  const want = heading.trim().toLowerCase();
  const start = lines.findIndex((l) => l.trim().toLowerCase() === want);
  if (start === -1) return null;
  const level = headingLevel(heading);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return { start, end };
}

/** Text of a section (without its heading), trimmed. "" if missing. */
export function sectionText(content: string, heading: string): string {
  const lines = content.split("\n");
  const b = findSection(lines, heading);
  return b ? lines.slice(b.start + 1, b.end).join("\n").trim() : "";
}

export function hasSection(content: string, heading: string): boolean {
  return findSection(content.split("\n"), heading) !== null;
}

/**
 * Replaces the body of a section, or appends the section at the end of the note
 * (or before `beforeHeading` if given and present) when it doesn't exist.
 */
export function replaceSection(content: string, heading: string, body: string, beforeHeading?: string): string {
  const lines = content.split("\n");
  const b = findSection(lines, heading);
  const block = [heading.trim(), ...body.trim().split("\n"), ""];
  if (b) {
    lines.splice(b.start, b.end - b.start, ...block);
    return lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  const before = beforeHeading ? findSection(lines, beforeHeading) : null;
  if (before) {
    lines.splice(before.start, 0, ...block);
    return lines.join("\n");
  }
  const base = content.replace(/\s*$/, "");
  return `${base}${base ? "\n\n" : ""}${block.join("\n")}`;
}

/** Appends lines at the end of a section (after its last non-blank line), creating the section if missing. */
export function appendToSection(content: string, heading: string, newLines: string[]): string {
  const lines = content.split("\n");
  const b = findSection(lines, heading);
  if (!b) return replaceSection(content, heading, newLines.join("\n"));
  let at = b.end;
  while (at > b.start + 1 && lines[at - 1].trim() === "") at--;
  lines.splice(at, 0, ...newLines);
  return lines.join("\n");
}

/** Splits a note into its frontmatter block (with trailing newline) and body. */
export function splitFrontmatter(content: string): { frontmatter: string; body: string } {
  const m = content.match(/^---\n[\s\S]*?\n---\n?/);
  return m ? { frontmatter: m[0], body: content.slice(m[0].length) } : { frontmatter: "", body: content };
}
