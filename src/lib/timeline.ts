// Pure logic for automatic "## Timeline" entries on status/stage changes.
import { sectionText } from "./sections";

export interface Tracked {
  status: string;
  stage: string;
}

const norm = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase());

export function tracked(fm: Record<string, unknown>): Tracked {
  return { status: norm(fm.status), stage: norm(fm.stage) };
}

/** Human-readable changes between two snapshots, e.g. ["status applied → interviewing"]. */
export function describeChanges(prev: Tracked, next: Tracked): string[] {
  const out: string[] = [];
  for (const field of ["status", "stage"] as const) {
    const a = prev[field];
    const b = next[field];
    if (a === b || !b) continue;
    out.push(a ? `${field} ${a} → ${b}` : `${field} set to ${b}`);
  }
  return out;
}

/** True if the Timeline already has a line for `date` mentioning `value` (e.g. written by another tool). */
export function alreadyLogged(content: string, date: string, value: string): boolean {
  const v = value.toLowerCase();
  return sectionText(content, "## Timeline")
    .split("\n")
    .some((l) => l.includes(date) && l.toLowerCase().includes(v));
}
