// Pure property checker: per-type rules → list of issues, with safe automatic fixes where possible.

export interface TypeRules {
  required?: string[];
  enums?: Record<string, string[]>;
  dates?: string[];
  numbers?: Record<string, [number, number]>;
  /** Required only when another property has one of these values, e.g. {"applied": {"status": ["applied", ...]}} */
  requiredWhen?: Record<string, Record<string, string[]>>;
}
export type Schema = Record<string, TypeRules>;

const APP_SUBMITTED = ["applied", "interviewing", "offer", "rejected", "ghosted", "withdrawn"];

export const DEFAULT_SCHEMA: Schema = {
  application: {
    required: ["company", "role", "status"],
    enums: { status: ["wishlist", "applied", "interviewing", "offer", "rejected", "ghosted", "withdrawn", "networking"] },
    dates: ["applied", "next_step_date", "deadline", "last_contact", "created"],
    numbers: { fit: [1, 5] },
    requiredWhen: { applied: { status: APP_SUBMITTED } },
  },
  class: { required: ["term", "status"], enums: { status: ["active", "completed", "planned", "dropped"] }, numbers: { credits: [0, 12] } },
  project: { required: ["status"], enums: { status: ["active", "paused", "completed"] } },
  resource: { enums: { status: ["to-read", "reading", "done", "reference"] } },
  story: { required: ["primary_competency", "strength"], numbers: { strength: [1, 5] } },
};

export interface Issue {
  path: string;
  type: string;
  key: string;
  value: unknown;
  problem: "missing" | "not allowed" | "bad date" | "out of range" | "not a number";
  detail: string;
  fix?: unknown; // a safe replacement value, when one is obvious
}

const empty = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** The allowed value a bad one obviously means: same ignoring case/spaces, a prefix ("interview" → "interviewing"), or a typo. */
export function suggestEnum(value: string, allowed: string[]): string | undefined {
  const v = value.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const exact = allowed.find((a) => a.toLowerCase() === v);
  if (exact) return exact;
  const prefix = allowed.filter((a) => v.length >= 4 && (a.startsWith(v) || v.startsWith(a)));
  if (prefix.length === 1) return prefix[0];
  const close = allowed.map((a) => [a, editDistance(v, a)] as const).filter(([, d]) => d <= 2).sort((x, y) => x[1] - y[1]);
  return close.length && (close.length === 1 || close[0][1] < close[1][1]) ? close[0][0] : undefined;
}

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;

/** Normalizes common date spellings to YYYY-MM-DD ("12/5/2026", "2026/12/05"). */
export function fixDate(value: string): string | undefined {
  const v = value.trim();
  let m = v.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // US M/D/YYYY
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return undefined;
}

export function checkNote(path: string, fm: Record<string, unknown>, schema: Schema): Issue[] {
  const type = String(fm.type ?? "").trim().toLowerCase();
  const rules = schema[type];
  if (!rules) return [];
  const issues: Issue[] = [];
  const add = (i: Omit<Issue, "path" | "type">) => issues.push({ path, type, ...i });

  for (const key of rules.required ?? []) if (empty(fm[key])) add({ key, value: fm[key], problem: "missing", detail: `${type} notes need ${key}` });
  for (const [key, cond] of Object.entries(rules.requiredWhen ?? {})) {
    if (!empty(fm[key])) continue;
    const hit = Object.entries(cond).find(([k, vals]) => vals.includes(String(fm[k] ?? "").trim().toLowerCase()));
    if (hit) add({ key, value: fm[key], problem: "missing", detail: `needed when ${hit[0]} is ${String(fm[hit[0]]).toLowerCase()}` });
  }
  for (const [key, allowed] of Object.entries(rules.enums ?? {})) {
    const v = fm[key];
    if (empty(v)) continue;
    const s = String(v);
    if (allowed.includes(s)) continue;
    add({ key, value: v, problem: "not allowed", detail: `allowed: ${allowed.join(", ")}`, fix: suggestEnum(s, allowed) });
  }
  for (const key of rules.dates ?? []) {
    const v = fm[key];
    if (empty(v) || v instanceof Date || ISO.test(String(v).trim())) continue;
    add({ key, value: v, problem: "bad date", detail: "use YYYY-MM-DD", fix: fixDate(String(v)) });
  }
  for (const [key, [lo, hi]] of Object.entries(rules.numbers ?? {})) {
    const v = fm[key];
    if (empty(v)) continue;
    const n = Number(v);
    if (isNaN(n)) add({ key, value: v, problem: "not a number", detail: `${lo}–${hi}` });
    else if (n < lo || n > hi) add({ key, value: v, problem: "out of range", detail: `${lo}–${hi}` });
    else if (typeof v === "string") add({ key, value: v, problem: "not a number", detail: "stored as text", fix: n });
  }
  // Type itself: "Application" → "application" so type filters and Bases match.
  if (typeof fm.type === "string" && fm.type !== type) add({ key: "type", value: fm.type, problem: "not allowed", detail: "types are lowercase", fix: type });
  return issues;
}

/** Validates a user-edited schema JSON; returns the schema or throws with a readable message. */
export function parseSchema(json: string): Schema {
  const s = JSON.parse(json);
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("Schema must be a JSON object keyed by type.");
  for (const [type, r] of Object.entries(s as Record<string, any>)) {
    if (!r || typeof r !== "object") throw new Error(`"${type}" must be an object.`);
    if (r.required && !Array.isArray(r.required)) throw new Error(`"${type}.required" must be a list.`);
    for (const [k, v] of Object.entries(r.enums ?? {})) if (!Array.isArray(v)) throw new Error(`"${type}.enums.${k}" must be a list.`);
    for (const [k, v] of Object.entries(r.numbers ?? {})) if (!Array.isArray(v) || v.length !== 2) throw new Error(`"${type}.numbers.${k}" must be [min, max].`);
  }
  return s as Schema;
}
