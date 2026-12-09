// Pure helpers for "carry forward unfinished tasks" between daily notes.

const OPEN_TASK = /^(\s*)[-*+] \[ \] (.+)$/;
const ANY_TASK = /^\s*[-*+] \[.\] (.+)$/;

/** Returns open task lines (indentation kept) outside fenced code blocks. */
export function extractOpenTasks(content: string): string[] {
  const out: string[] = [];
  let inFence = false;
  for (const line of content.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && OPEN_TASK.test(line)) out.push(line.replace(/\s+$/, ""));
  }
  return out;
}

/** Text of every task (any checkbox state) in a note, used for de-duplication. */
export function taskTexts(content: string): Set<string> {
  const set = new Set<string>();
  for (const line of content.split("\n")) {
    const m = line.match(ANY_TASK);
    if (m) set.add(m[1].trim());
  }
  return set;
}

/**
 * Inserts tasks under `heading` (e.g. "## Carry-Forward"), skipping ones already in the note.
 * Returns the new content and how many tasks were added.
 */
export function insertTasksUnderHeading(
  content: string,
  heading: string,
  tasks: string[]
): { content: string; added: string[] } {
  const existing = taskTexts(content);
  const added = tasks.filter((t) => {
    const m = t.match(OPEN_TASK);
    return m ? !existing.has(m[2].trim()) : false;
  });
  if (!added.length) return { content, added };

  const lines = content.split("\n");
  const headingIdx = lines.findIndex((l) => l.trim() === heading.trim());

  if (headingIdx === -1) {
    const base = content.replace(/\s*$/, "");
    const sep = base ? "\n\n" : "";
    return { content: `${base}${sep}${heading}\n${added.join("\n")}\n`, added };
  }

  // Section ends at the next heading of the same or higher level, or end of file.
  const level = (heading.match(/^#+/) ?? ["#"])[0].length;
  let end = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+)\s/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  // Insert after the last non-blank line of the section.
  let insertAt = end;
  while (insertAt > headingIdx + 1 && lines[insertAt - 1].trim() === "") insertAt--;
  lines.splice(insertAt, 0, ...added);
  return { content: lines.join("\n"), added };
}

/** Marks the given open tasks as forwarded: "- [ ]" → "- [>]". */
export function markForwarded(content: string, tasks: string[]): string {
  const targets = new Set(tasks);
  return content
    .split("\n")
    .map((l) => (targets.has(l.replace(/\s+$/, "")) ? l.replace(/\[ \]/, "[>]") : l))
    .join("\n");
}
