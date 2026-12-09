// Pure logic for folder index ("hub") notes: one note per folder that links to every note in it,
// each with a one-line description, so a reader can pick what to open instead of reading everything.

export const INDEX_START = "<!-- folder-index:start -->";
export const INDEX_END = "<!-- folder-index:end -->";

const MAX_DESCRIPTION = 140;

export interface NoteInfo {
  /** Vault path, e.g. "Biz/Pricing.md". */
  path: string;
  /** Text to put inside [[ ]] (the shortest link text that is not ambiguous). */
  link: string;
  description: string;
}

export interface IndexGroup {
  /** "" for notes directly in the folder, otherwise the subfolder path. */
  label: string;
  items: { link: string; description: string }[];
}

function clip(text: string): string {
  if (text.length <= MAX_DESCRIPTION) return text;
  const cut = text.slice(0, MAX_DESCRIPTION);
  const space = cut.lastIndexOf(" ");
  return (space > 40 ? cut.slice(0, space) : cut).replace(/[\s.,;:—-]+$/, "") + "…";
}

function plain(text: string): string {
  return text
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * One-line description of a note: the `description` or `summary` property, else the AI summary callout,
 * else the first line of ordinary text. Returns "" when the note has none of these.
 */
export function describeNote(content: string, frontmatter?: Record<string, unknown> | null): string {
  for (const key of ["description", "summary"]) {
    const v = frontmatter?.[key];
    if (typeof v === "string" && v.trim()) return clip(plain(v));
  }
  const body = content.replace(/^---\n[\s\S]*?\n---\n/, "");

  const callout = body.match(/^> \[!summary\][^\n]*\n> ?(\S.*)$/m);
  if (callout) return clip(plain(callout[1]));

  let inFence = false;
  for (const raw of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    const line = raw.trim();
    if (inFence || !line) continue;
    if (/^(#{1,6}\s|>|\||<!--|%%|!\[|---+$|\*\*\*+$)/.test(line)) continue; // heading, quote, table, comment, embed, rule
    if (/^[-*+] \[.\]/.test(line)) continue; // task
    const text = plain(line.replace(/^([-*+]|\d+[.)])\s+/, ""));
    if (text) return clip(text);
  }
  return "";
}

/**
 * Picks what the hub note of `folder` should link to:
 * notes directly in the folder; for a subfolder that has its own hub note, only that hub;
 * for a subfolder without one, its notes in a group of their own.
 */
export function buildIndex(folder: string, notes: NoteInfo[]): IndexGroup[] {
  const prefix = folder ? `${folder}/` : "";
  const hub = folder ? `${prefix}${folder.split("/").pop()}.md` : "";
  const paths = new Set(notes.map((n) => n.path));
  const groups = new Map<string, IndexGroup["items"]>();

  for (const n of notes) {
    if (!n.path.startsWith(prefix) || n.path === hub) continue;
    const segments = n.path.slice(prefix.length).split("/");
    let label = "";
    if (segments.length > 1) {
      const subHub = `${prefix}${segments[0]}/${segments[0]}.md`;
      if (paths.has(subHub)) {
        if (n.path !== subHub) continue; // reached through the subfolder's own hub
      } else {
        label = segments.slice(0, -1).join("/");
      }
    }
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push({ link: n.link, description: n.description });
  }

  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  return Array.from(groups.keys())
    .sort(byName)
    .map((label) => ({ label, items: groups.get(label)!.sort((a, b) => byName(a.link, b.link)) }));
}

export function renderIndexBlock(groups: IndexGroup[]): string {
  const body = groups
    .map((g) => {
      const lines = g.items.map((i) => `- [[${i.link}]]${i.description ? ` — ${i.description}` : ""}`);
      return (g.label ? `**${g.label}**\n` : "") + lines.join("\n");
    })
    .join("\n\n");
  return `${INDEX_START}\n${body || "_No notes yet._"}\n${INDEX_END}`;
}

/** Replaces the generated block in place, or adds it at the end. Text outside the markers is never touched. */
export function upsertIndexBlock(content: string, block: string): string {
  const start = content.indexOf(INDEX_START);
  const end = start === -1 ? -1 : content.indexOf(INDEX_END, start);
  if (start !== -1 && end !== -1) return content.slice(0, start) + block + content.slice(end + INDEX_END.length);
  const base = content.replace(/\s*$/, "");
  return `${base}${base ? "\n\n" : ""}${block}\n`;
}
