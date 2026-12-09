// Small date helpers that work on "YYYY-MM-DD" strings (no Moment, so they're unit-testable).

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;

/** Parses YYYY-MM-DD (also accepts a full ISO timestamp or a Date). Returns null when invalid/empty. */
export function parseDate(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  if (typeof v !== "string") return null;
  const m = v.trim().match(ISO);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? null : d;
}

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Today's local date as YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function addDays(iso: string, days: number): string {
  const d = parseDate(iso);
  if (!d) throw new Error(`Bad date: ${iso}`);
  return toIso(new Date(d.getTime() + days * 86400000));
}
