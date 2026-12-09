// Pure helpers for reviewing stale tasks (Tasks plugin emoji format).
import { daysBetween, parseDate } from "./dates";

const TASK = /^(\s*[-*+] )\[ \] (.*)$/;
const DATE = "(\\d{4}-\\d{2}-\\d{2})";
const field = (emoji: string) => new RegExp(`${emoji}\\uFE0F?\\s*${DATE}`, "u");
const DUE = field("📅");
const SCHEDULED = field("⏳");
const CREATED = field("➕");

export interface StaleTask {
  path: string;
  line: number; // 0-based line index
  raw: string;
  text: string; // task text without the date fields
  due?: string;
  reason: string;
  age: number; // days overdue or days untouched; higher = more stale
  overdue: boolean;
}

export interface TaskSource {
  path: string;
  modified: string; // YYYY-MM-DD of last edit
  content: string;
}

/** Task text with Tasks-plugin fields removed, for display. */
export function taskLabel(body: string): string {
  return body.replace(/[📅⏳➕🛫✅❌🔁⏫🔼🔽🔺⏬]️?\s*(\d{4}-\d{2}-\d{2})?/gu, "").replace(/\s{2,}/g, " ").trim();
}

/**
 * Open tasks that are overdue (📅 or ⏳ before today), or have no due date and have been
 * sitting `staleDays`+ days (since ➕ created, else since the note was last edited).
 */
export function findStaleTasks(sources: TaskSource[], todayIso: string, staleDays: number): StaleTask[] {
  const today = parseDate(todayIso)!;
  const out: StaleTask[] = [];
  for (const src of sources) {
    let inFence = false;
    src.content.split("\n").forEach((raw, i) => {
      if (/^\s*(```|~~~)/.test(raw)) inFence = !inFence;
      const m = !inFence && raw.match(TASK);
      if (!m) return;
      const body = m[2];
      const text = taskLabel(body);
      if (!text || /<%|\{\{/.test(body)) return; // empty or template placeholder
      const due = body.match(DUE)?.[1] ?? body.match(SCHEDULED)?.[1];
      if (due) {
        const d = parseDate(due);
        if (d && d < today) {
          const n = daysBetween(d, today);
          out.push({ path: src.path, line: i, raw, text, due, overdue: true, age: n + 10000, reason: `overdue ${n} day${n === 1 ? "" : "s"} (due ${due})` });
        }
        return;
      }
      const since = parseDate(body.match(CREATED)?.[1]) ?? parseDate(src.modified);
      if (!since) return;
      const n = daysBetween(since, today);
      if (n >= staleDays) out.push({ path: src.path, line: i, raw, text, overdue: false, age: n, reason: `untouched ${n} days` });
    });
  }
  return out.sort((a, b) => b.age - a.age || a.path.localeCompare(b.path) || a.line - b.line);
}

export function completeTask(line: string, today: string): string {
  return line.replace(/\[ \]/, "[x]").replace(/\s*$/, ` ✅ ${today}`);
}

export function cancelTask(line: string, today: string): string {
  return line.replace(/\[ \]/, "[-]").replace(/\s*$/, ` ❌ ${today}`);
}

/** Sets (or replaces) the 📅 due date. */
export function rescheduleTask(line: string, date: string): string {
  return DUE.test(line) ? line.replace(DUE, `📅 ${date}`) : line.replace(/\s*$/, ` 📅 ${date}`);
}

/**
 * Replaces the task line in `content`. Uses the remembered line index if it still matches,
 * otherwise the only line equal to `raw`. Returns null if the task can't be found safely.
 */
export function replaceTaskLine(content: string, line: number, raw: string, next: string): string | null {
  const lines = content.split("\n");
  let at = lines[line] === raw ? line : -1;
  if (at === -1) {
    const hits = lines.map((l, i) => (l === raw ? i : -1)).filter((i) => i >= 0);
    if (hits.length !== 1) return null;
    at = hits[0];
  }
  lines[at] = next;
  return lines.join("\n");
}
