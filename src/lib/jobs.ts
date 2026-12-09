// Pure job-search logic shared by the analytics view, follow-ups, timelines and duplicate checks.
import { daysBetween, parseDate } from "./dates";

export const SUBMITTED = ["applied", "interviewing", "offer", "rejected", "ghosted", "withdrawn"];
export const HEARD_BACK = ["interviewing", "offer", "rejected", "withdrawn"];
export const INTERVIEWED = ["interviewing", "offer"];
/** Statuses where the application is still open and may need a follow-up. */
export const OPEN_STATUSES = ["applied", "interviewing", "offer", "networking"];

export interface ApplicationRecord {
  path: string;
  name: string;
  company: string;
  role: string;
  status: string;
  stage: string;
  source: string;
  location: string;
  applied: string; // YYYY-MM-DD or ""
  created: string;
  lastContact: string;
  nextStep: string;
  nextStepDate: string;
  followUp: boolean;
  fit: number | null;
  competencies: string[];
  requiredSkills: string[];
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const date = (v: unknown) => {
  const d = parseDate(v);
  return d ? d.toISOString().slice(0, 10) : "";
};
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v) ? str(v).split(",").map((x) => x.trim()) : []);

export function toApplication(path: string, fm: Record<string, unknown>): ApplicationRecord {
  const fit = Number(fm.fit);
  return {
    path,
    name: path.split("/").pop()!.replace(/\.md$/, ""),
    company: str(fm.company),
    role: str(fm.role),
    status: str(fm.status).toLowerCase() || "unknown",
    stage: str(fm.stage).toLowerCase(),
    source: str(fm.source),
    location: str(fm.location),
    applied: date(fm.applied),
    created: date(fm.created),
    lastContact: date(fm.last_contact),
    nextStep: str(fm.next_step),
    nextStepDate: date(fm.next_step_date),
    followUp: fm.follow_up === true || str(fm.follow_up).toLowerCase() === "true",
    fit: fm.fit === null || fm.fit === undefined || fm.fit === "" || isNaN(fit) ? null : fit,
    competencies: list(fm.competencies),
    requiredSkills: list(fm.required_skills),
  };
}

// ---------- Grouping ----------

const ROLE_BUCKETS: [string, RegExp][] = [
  ["Data & analytics", /\bdata\b|analytics|\bbi\b|business intelligence|\bsql\b|tableau|power bi|machine learning|\bml\b|\bai\b/i],
  ["Business & operations", /business analyst|operations|\bops\b|consult|strategy|project|product|process|supply chain|erp|sap/i],
  ["Marketing & comms", /marketing|brand|social media|content|communications|\bpr\b|growth/i],
  ["Software & IT", /software|developer|engineer|\bit\b|technical|technology|information|cyber|security|systems|support|network/i],
  ["Finance & accounting", /financ|account|audit|tax|treasury|investment|bank|credit/i],
  ["Insurance & risk", /underwrit|claims|insurance|actuar|risk/i],
  ["Sales & customer", /sales|customer|client|account manager/i],
  ["Analyst (general)", /analyst|insights/i],
  ["Role not named", /^(|role|tbd|n\/a)$|not (specified|named)|unknown/i],
  ["Internships & programs", /intern|program|graduate|student|ambassador|fellow|co-?op|rotational|summer|fall|spring/i],
];

export function roleCategory(role: string): string {
  for (const [name, re] of ROLE_BUCKETS) if (re.test(role.trim())) return name;
  return "Other";
}

export function locationType(location: string): string {
  const l = location.toLowerCase();
  if (!l) return "Not specified";
  if (/remote/.test(l)) return "Remote";
  if (/hybrid/.test(l)) return "Hybrid";
  return "On-site";
}

// ---------- Timeline ----------

/** Days from applied to the first timeline entry that shows a response (reply, rejection, interview, offer). */
export function responseDays(app: ApplicationRecord, timeline: string): number | null {
  const applied = parseDate(app.applied);
  if (!applied || !HEARD_BACK.includes(app.status)) return null;
  for (const line of timeline.split("\n")) {
    const m = line.match(/^\s*-\s*(\d{4}-\d{2}-\d{2})\s*:?\s*(.*)$/);
    if (!m) continue;
    if (!/reject|interview|offer|assessment|screen|withdr|replied|response|heard back|→/i.test(m[2])) continue;
    if (/ghost/i.test(m[2])) continue;
    const d = parseDate(m[1]);
    if (d && d > applied) return daysBetween(applied, d);
  }
  // Same-day "responses" are ignored: imported notes often record the last update as the applied date.
  const lc = parseDate(app.lastContact);
  return lc && lc > applied ? daysBetween(applied, lc) : null;
}

// ---------- Stats ----------

export interface GroupStat {
  key: string;
  submitted: number;
  heardBack: number;
  interviews: number;
  responseRate: number; // 0..1
  interviewRate: number;
}

export interface JobStats {
  total: number;
  submitted: number;
  heardBack: number;
  interviews: number;
  offers: number;
  ghosted: number;
  rejected: number;
  pending: number;
  wishlist: number;
  responseRate: number;
  interviewRate: number;
  bySource: GroupStat[];
  byRole: GroupStat[];
  byLocation: GroupStat[];
  byMonth: { month: string; count: number }[];
  medianResponseDays: number | null;
  responseSamples: number;
  missingApplied: number;
  missingSource: number;
}

function group(apps: ApplicationRecord[], keyOf: (a: ApplicationRecord) => string): GroupStat[] {
  const m = new Map<string, ApplicationRecord[]>();
  for (const a of apps) {
    const k = keyOf(a) || "Not specified";
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(a);
  }
  return [...m.entries()]
    .map(([key, list]) => {
      const heardBack = list.filter((a) => HEARD_BACK.includes(a.status)).length;
      const interviews = list.filter((a) => INTERVIEWED.includes(a.status) || /interview/.test(a.stage)).length;
      return {
        key,
        submitted: list.length,
        heardBack,
        interviews,
        responseRate: list.length ? heardBack / list.length : 0,
        interviewRate: list.length ? interviews / list.length : 0,
      };
    })
    .sort((a, b) => b.submitted - a.submitted || a.key.localeCompare(b.key));
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/** `timelines` maps note path → "## Timeline" text (optional; improves time-to-response). */
export function computeJobStats(all: ApplicationRecord[], timelines: Record<string, string> = {}): JobStats {
  const submitted = all.filter((a) => SUBMITTED.includes(a.status));
  const count = (s: string) => all.filter((a) => a.status === s).length;
  const heardBack = submitted.filter((a) => HEARD_BACK.includes(a.status)).length;
  const interviews = submitted.filter((a) => INTERVIEWED.includes(a.status) || /interview/.test(a.stage)).length;

  const months = new Map<string, number>();
  for (const a of submitted) {
    if (a.applied) months.set(a.applied.slice(0, 7), (months.get(a.applied.slice(0, 7)) ?? 0) + 1);
  }
  const days = submitted
    .map((a) => responseDays(a, timelines[a.path] ?? ""))
    .filter((d): d is number => d !== null);

  return {
    total: all.length,
    submitted: submitted.length,
    heardBack,
    interviews,
    offers: count("offer"),
    ghosted: count("ghosted"),
    rejected: count("rejected"),
    pending: count("applied"),
    wishlist: count("wishlist"),
    responseRate: submitted.length ? heardBack / submitted.length : 0,
    interviewRate: submitted.length ? interviews / submitted.length : 0,
    bySource: group(submitted, (a) => a.source),
    byRole: group(submitted, (a) => roleCategory(a.role)),
    byLocation: group(submitted, (a) => locationType(a.location)),
    byMonth: [...months.entries()].sort().map(([month, c]) => ({ month, count: c })),
    medianResponseDays: median(days),
    responseSamples: days.length,
    missingApplied: submitted.filter((a) => !a.applied).length,
    missingSource: submitted.filter((a) => !a.source).length,
  };
}

/** Keeps applications whose applied (or created) date is within the last `days` days of `today`. */
export function filterByDays(apps: ApplicationRecord[], days: number | null, today: string): ApplicationRecord[] {
  if (days === null) return apps;
  const t = parseDate(today)!;
  return apps.filter((a) => {
    const d = parseDate(a.applied || a.created);
    return d !== null && daysBetween(d, t) <= days;
  });
}
