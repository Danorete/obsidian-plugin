// Pure grade / GPA math for class notes (type: class with term, grade, credits).

export interface ClassRecord {
  path: string;
  name: string;
  term: string;
  status: string;
  grade: string;
  credits: number;
}

export const DEFAULT_CREDITS = 3;

const LETTER: Record<string, number> = {
  "A+": 4.0, A: 4.0, "A-": 3.7, "B+": 3.3, B: 3.0, "B-": 2.7, "C+": 2.3, C: 2.0, "C-": 1.7, "D+": 1.3, D: 1.0, "D-": 0.7, F: 0,
};

/** Grades that don't count toward GPA. */
const NON_GPA = /^(p|pass|s|u|w|wf|i|ip|nr|au|audit|cr|nc)$/i;

/**
 * Grade points for a letter or percentage. Returns null for empty / pass-fail / withdrawn grades.
 * Percentages use the plain 90/80/70/60 scale. `aPlus` lets schools that give 4.3 for A+ say so.
 */
export function gradePoints(grade: unknown, aPlus = 4.0): number | null {
  const g = String(grade ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!g || NON_GPA.test(g)) return null;
  if (g === "A+") return aPlus;
  if (g in LETTER) return LETTER[g];
  const n = Number(g.replace(/%$/, ""));
  if (!isNaN(n) && n >= 0 && n <= 100) return n >= 90 ? 4 : n >= 80 ? 3 : n >= 70 ? 2 : n >= 60 ? 1 : 0;
  return null;
}

/** Sort key for "Fall 2025", "Spring 2026", "2025 Summer", "FA25"… Unknown terms sort last. */
export function termKey(term: string): number {
  const t = term.toLowerCase();
  const y4 = t.match(/(19|20)\d{2}/);
  const y2 = !y4 ? t.match(/\b(?:fa|sp|su|wi)\s*(\d{2})\b/) : null;
  const year = y4 ? Number(y4[0]) : y2 ? 2000 + Number(y2[1]) : NaN;
  if (isNaN(year)) return Number.MAX_SAFE_INTEGER;
  const season = /spring|\bsp/.test(t) ? 1 : /summer|\bsu/.test(t) ? 2 : /fall|autumn|\bfa/.test(t) ? 3 : /winter|\bwi/.test(t) ? 0 : 1.5;
  return year * 10 + season;
}

export function toClass(path: string, fm: Record<string, unknown>): ClassRecord {
  const credits = Number(fm.credits ?? fm.credit_hours);
  return {
    path,
    name: path.split("/").pop()!.replace(/\.md$/, ""),
    term: String(fm.term ?? "").trim() || "No term",
    status: String(fm.status ?? "").trim().toLowerCase(),
    grade: String(fm.grade ?? "").trim(),
    credits: fm.credits === undefined && fm.credit_hours === undefined ? DEFAULT_CREDITS : isNaN(credits) ? DEFAULT_CREDITS : credits,
  };
}

export interface TermSummary {
  term: string;
  classes: ClassRecord[];
  gpaCredits: number;
  points: number;
  gpa: number | null;
  ungraded: number; // completed but no grade
}

export interface GpaReport {
  terms: TermSummary[];
  cumulative: number | null;
  gpaCredits: number;
  earnedCredits: number; // completed classes, graded or not (except W/F)
  inProgress: ClassRecord[];
  missingGrades: ClassRecord[];
}

export function computeGpa(classes: ClassRecord[], aPlus = 4.0): GpaReport {
  const byTerm = new Map<string, ClassRecord[]>();
  for (const c of classes) {
    if (c.status === "dropped" || c.status === "planned") continue;
    if (!byTerm.has(c.term)) byTerm.set(c.term, []);
    byTerm.get(c.term)!.push(c);
  }
  let totalPts = 0, totalCr = 0, earned = 0;
  const missing: ClassRecord[] = [];
  const terms = [...byTerm.entries()]
    .sort((a, b) => termKey(a[0]) - termKey(b[0]) || a[0].localeCompare(b[0]))
    .map(([term, list]) => {
      let pts = 0, cr = 0, ungraded = 0;
      for (const c of list) {
        const gp = gradePoints(c.grade, aPlus);
        if (gp !== null) {
          pts += gp * c.credits;
          cr += c.credits;
        } else if (c.status === "completed" && !c.grade) {
          ungraded++;
          missing.push(c);
        }
        if (c.status === "completed" && !/^(w|wf|f)$/i.test(c.grade)) earned += c.credits;
      }
      totalPts += pts;
      totalCr += cr;
      return { term, classes: list.sort((a, b) => a.name.localeCompare(b.name)), gpaCredits: cr, points: pts, gpa: cr ? round2(pts / cr) : null, ungraded };
    });
  return {
    terms,
    cumulative: totalCr ? round2(totalPts / totalCr) : null,
    gpaCredits: totalCr,
    earnedCredits: earned,
    inProgress: classes.filter((c) => c.status === "active"),
    missingGrades: missing,
  };
}

/**
 * Score needed on the final to finish with `target`%:
 * current% counts for (100 - finalWeight)% of the grade, the final for finalWeight%.
 */
export function neededOnFinal(current: number, finalWeight: number, target: number): number | null {
  if (!(finalWeight > 0 && finalWeight <= 100)) return null;
  const w = finalWeight / 100;
  return round2((target - current * (1 - w)) / w);
}

/** GPA needed across `nextCredits` more credits to reach `target` cumulative. */
export function neededTermGpa(report: GpaReport, target: number, nextCredits: number): number | null {
  if (nextCredits <= 0) return null;
  const pts = (report.cumulative ?? 0) * report.gpaCredits;
  return round2((target * (report.gpaCredits + nextCredits) - pts) / nextCredits);
}

const round2 = (x: number) => Math.round(x * 100) / 100;
