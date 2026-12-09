// Pure helpers for the session log: a daily note with a short Index on top and the Detail below,
// so a person or an AI agent can scan the index lines without reading the whole note.

export interface LogEntry {
  /** Clock time shown on the index line, e.g. "14:05". */
  time: string;
  title: string;
  detail: string;
}

export interface LogOptions {
  indexHeading?: string;
  detailHeading?: string;
  /** Exact strings to mask as well (e.g. the API keys saved in the plugin settings). */
  secrets?: string[];
}

export const DEFAULT_INDEX_HEADING = "## Index";
export const DEFAULT_DETAIL_HEADING = "## Detail";

const SECRET_PATTERNS = [
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

/** Masks things that look like API keys or tokens, so they never land in a synced or shared note. */
export function redactSecrets(text: string, extra: string[] = []): string {
  let out = text;
  for (const s of extra) if (s && s.length >= 8) out = out.split(s).join("[redacted]");
  for (const p of SECRET_PATTERNS) out = out.replace(p, "[redacted]");
  return out;
}

/** One-line title that is safe inside a heading and a [[#heading]] link. */
export function cleanTitle(raw: string): string {
  const t = raw.replace(/[#|^:[\]%\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return t || "Untitled";
}

function headingLevel(heading: string): number {
  return (heading.match(/^#+/) ?? ["##"])[0].length;
}

/** Index of the line after the section that starts at `headingIdx` (next heading of the same or a higher level). */
function sectionEnd(lines: string[], headingIdx: number, level: number): number {
  for (let i = headingIdx + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) return i;
  }
  return lines.length;
}

/** Appends `block` to the section under `heading`. A missing section is created at the top or the end. */
function appendToSection(content: string, heading: string, block: string[], createAt: "top" | "end"): string {
  const lines = content.split("\n");
  const headingIdx = lines.findIndex((l) => l.trim() === heading.trim());

  if (headingIdx === -1) {
    const section = `${heading}\n${block.join("\n")}\n`;
    if (createAt === "end") {
      const base = content.replace(/\s*$/, "");
      return `${base}${base ? "\n\n" : ""}${section}`;
    }
    const fm = content.match(/^---\n[\s\S]*?\n---\n/);
    const fmEnd = fm ? fm[0].length : 0;
    const rest = content.slice(fmEnd).replace(/^\n+/, "");
    return content.slice(0, fmEnd) + section + (rest ? `\n${rest}` : "");
  }

  let insertAt = sectionEnd(lines, headingIdx, headingLevel(heading));
  while (insertAt > headingIdx + 1 && lines[insertAt - 1].trim() === "") insertAt--;
  lines.splice(insertAt, 0, ...block);
  return lines.join("\n");
}

/** Headings in the detail text would end the Detail section early, so they become bold lines. */
function flattenHeadings(detail: string): string[] {
  let inFence = false;
  return detail.split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^#{1,6}\s+(.*)$/);
    return m ? `**${m[1].trim()}**` : line;
  });
}

function existingHeadings(content: string): Set<string> {
  const set = new Set<string>();
  for (const line of content.split("\n")) {
    const m = line.match(/^#{1,6}\s+(.*)$/);
    if (m) set.add(m[1].trim().toLowerCase());
  }
  return set;
}

/**
 * Adds one entry: an index line `- 14:05 — [[#Title]]` in the Index section (created at the top of the note)
 * and a `### Title` block in the Detail section (created at the end). Returns the heading that was used.
 */
export function addLogEntry(content: string, entry: LogEntry, opts: LogOptions = {}): { content: string; heading: string } {
  const indexHeading = opts.indexHeading || DEFAULT_INDEX_HEADING;
  const detailHeading = opts.detailHeading || DEFAULT_DETAIL_HEADING;

  const base = cleanTitle(redactSecrets(entry.title, opts.secrets));
  const taken = existingHeadings(content);
  let heading = base;
  for (let i = 2; taken.has(heading.toLowerCase()); i++) heading = `${base} (${i})`;

  const detail = redactSecrets(entry.detail, opts.secrets).trim();
  const entryLevel = "#".repeat(Math.min(headingLevel(detailHeading) + 1, 6));
  const block = [`${entryLevel} ${heading}`, ...(detail ? flattenHeadings(detail) : [])];

  let out = appendToSection(content, indexHeading, [`- ${entry.time} — [[#${heading}]]`], "top");
  out = appendToSection(out, detailHeading, block, "end");
  return { content: out, heading };
}

/** The index lines of a note (empty when the note has no Index section). */
export function readIndex(content: string, indexHeading = DEFAULT_INDEX_HEADING): string[] {
  const lines = content.split("\n");
  const headingIdx = lines.findIndex((l) => l.trim() === indexHeading.trim());
  if (headingIdx === -1) return [];
  const end = sectionEnd(lines, headingIdx, headingLevel(indexHeading));
  return lines.slice(headingIdx + 1, end).filter((l) => /^\s*[-*+] /.test(l)).map((l) => l.trim());
}
