// Pure logic for the Project Health Dashboard: task counting, grouping and sorting.

export interface ProjectInput {
  path: string;
  name: string;
  status?: unknown;
  priority?: unknown;
  /** Checkbox characters of every task in the note: " " = open, "x" = done, etc. */
  taskMarks: string[];
}

export interface ProjectCard {
  path: string;
  name: string;
  status: string;
  priority: string;
  done: number;
  total: number;
  percent: number;
}

export interface ProjectGroup {
  status: string;
  cards: ProjectCard[];
}

/** Cancelled "[-]" and forwarded "[>]" tasks don't count toward progress. */
export function countTasks(marks: string[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const m of marks) {
    if (m === "-" || m === ">") continue;
    total++;
    if (m !== " ") done++;
  }
  return { done, total };
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, critical: 0, high: 1, medium: 2, normal: 2, low: 3 };

function priorityRank(p: string): number {
  if (p === "") return 99;
  const n = Number(p);
  if (!isNaN(n)) return n; // numeric priorities: 1 = most important
  return PRIORITY_RANK[p.toLowerCase()] ?? 50;
}

function asText(v: unknown): string {
  if (Array.isArray(v)) return v.length ? String(v[0]) : "";
  return v === undefined || v === null ? "" : String(v).trim();
}

/**
 * Groups projects by status in the configured order (case-insensitive).
 * Unknown or missing statuses go to "Other" at the end. Hidden statuses are dropped.
 * Within a group: highest priority first, then least complete, then name.
 */
export function groupProjects(inputs: ProjectInput[], statusOrder: string[], hidden: string[] = []): ProjectGroup[] {
  const order = statusOrder.length ? statusOrder : ["Active", "Blocked", "Shipped"];
  const canonical = new Map(order.map((s) => [s.toLowerCase(), s]));
  const hide = new Set(hidden.map((h) => h.toLowerCase()));
  const groups = new Map<string, ProjectCard[]>();

  for (const p of inputs) {
    const raw = asText(p.status);
    const status = canonical.get(raw.toLowerCase()) ?? "Other";
    if (hide.has(status.toLowerCase())) continue;
    const { done, total } = countTasks(p.taskMarks);
    const card: ProjectCard = {
      path: p.path,
      name: p.name,
      status,
      priority: asText(p.priority),
      done,
      total,
      percent: total ? Math.round((done / total) * 100) : 0,
    };
    if (!groups.has(status)) groups.set(status, []);
    groups.get(status)!.push(card);
  }

  const sorted = [...order, "Other"].filter((s) => groups.has(s));
  return sorted.map((status) => ({
    status,
    cards: groups.get(status)!.sort(
      (a, b) =>
        priorityRank(a.priority) - priorityRank(b.priority) ||
        a.percent - b.percent ||
        a.name.localeCompare(b.name)
    ),
  }));
}

// ---------- Auto-detection (feature: make the dashboard match the vault) ----------

const STATUS_RANK: [RegExp, number][] = [
  [/^(active|in[- ]?progress|doing|ongoing|current)$/, 0],
  [/^(planned|planning|idea|ideas|backlog|todo|to-do|next)$/, 1],
  [/^(paused|blocked|on[- ]?hold|waiting|stalled)$/, 2],
  [/^(completed|complete|done|shipped|finished|archived|cancelled|canceled|dropped)$/, 4],
];

function statusRank(s: string): number {
  for (const [re, rank] of STATUS_RANK) if (re.test(s)) return rank;
  return 3; // unknown statuses sit before the "done" ones
}

export interface DetectInput {
  path: string;
  type?: unknown;
  status?: unknown;
}

/**
 * Looks at notes with `type: project` and returns the folder most of them live in
 * plus their status values in a sensible order (active → paused → done).
 * Returns null when the vault has no project notes.
 */
export function detectProjectSettings(notes: DetectInput[]): { folder: string; statuses: string[] } | null {
  const projects = notes.filter((n) => String(n.type ?? "").toLowerCase() === "project");
  if (!projects.length) return null;

  const folderCounts = new Map<string, number>();
  for (const p of projects) {
    const folder = p.path.includes("/") ? p.path.slice(0, p.path.indexOf("/")) : "";
    folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1);
  }
  const folder = [...folderCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];

  const seen = new Map<string, number>();
  for (const p of projects) {
    const s = String(p.status ?? "").trim().toLowerCase();
    if (s) seen.set(s, (seen.get(s) ?? 0) + 1);
  }
  const statuses = [...seen.keys()].sort((a, b) => statusRank(a) - statusRank(b) || (seen.get(b) ?? 0) - (seen.get(a) ?? 0));
  return { folder, statuses: statuses.length ? statuses : ["active", "paused", "completed"] };
}
