// Pure duplicate detection for application notes (same company + same/similar role).

export interface DupInput {
  path: string;
  company: string;
  role: string;
}

export interface DupMatch {
  path: string;
  kind: "same role" | "similar role";
}

const SUFFIXES = /\b(inc|llc|l\.l\.c|corp|corporation|company|co|ltd|limited|group|holdings|the|plc|lp|llp)\b/g;
const STOP = new Set(["and", "the", "of", "for", "a", "an", "to", "in", "at", "with", "-"]);
const UNNAMED = /^(|role|tbd|n\/a|unknown)$|not (specified|named)/i;

export function normCompany(c: string): string {
  return c.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(SUFFIXES, " ").replace(/\s+/g, " ").trim();
}

const TERM = /\b(spring|summer|fall|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|20\d\d)\b/g;

/** Season/month/year words in a role, e.g. "Fall 2026 IT Intern" → "2026 fall". */
export function termOf(r: string): string {
  return [...new Set(r.toLowerCase().match(TERM) ?? [])].sort().join(" ");
}

export function roleTokens(r: string): Set<string> {
  return new Set(
    r
      .toLowerCase()
      .replace(/internship/g, "intern")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOP.has(t) && !t.match(TERM))
  );
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  a.forEach((t) => b.has(t) && inter++);
  return inter / (a.size + b.size - inter);
}

/** Compares one application with others; returns likely duplicates. Unnamed roles are never matched. */
export function findDuplicatesOf(c: DupInput, others: DupInput[], threshold = 0.6): DupMatch[] {
  const company = normCompany(c.company);
  if (!company || UNNAMED.test(c.role.trim())) return [];
  const tokens = roleTokens(c.role);
  const out: DupMatch[] = [];
  for (const o of others) {
    if (o.path === c.path || normCompany(o.company) !== company || UNNAMED.test(o.role.trim())) continue;
    // Different cycles (e.g. "Fall 2026" vs "Summer 2027") are separate applications.
    const t1 = termOf(c.role);
    const t2 = termOf(o.role);
    if (t1 && t2 && t1 !== t2) continue;
    if (c.role.trim().toLowerCase() === o.role.trim().toLowerCase()) out.push({ path: o.path, kind: "same role" });
    else if (similarity(tokens, roleTokens(o.role)) >= threshold) out.push({ path: o.path, kind: "similar role" });
  }
  return out;
}

/** Groups of 2+ notes that look like the same application. */
export function findDuplicateGroups(apps: DupInput[], threshold = 0.6): DupInput[][] {
  const parent = new Map<string, string>(apps.map((a) => [a.path, a.path]));
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  const byCompany = new Map<string, DupInput[]>();
  for (const a of apps) {
    const k = normCompany(a.company);
    if (!k) continue;
    if (!byCompany.has(k)) byCompany.set(k, []);
    byCompany.get(k)!.push(a);
  }
  for (const list of byCompany.values()) {
    for (const a of list) {
      for (const m of findDuplicatesOf(a, list, threshold)) parent.set(find(m.path), find(a.path));
    }
  }
  const groups = new Map<string, DupInput[]>();
  for (const a of apps) {
    const root = find(a.path);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(a);
  }
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}
