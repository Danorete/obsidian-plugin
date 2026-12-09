// Pure weekly-review statistics: what happened between two dates, from the vault's own notes.

export interface WeekInput {
  applications: { name: string; applied: string; status: string; timeline: string }[];
  /** Completed-task dates (✅ YYYY-MM-DD) per note. */
  doneTasks: { path: string; dates: string[] }[];
  projects: { name: string; logDates: string[]; lastPush?: string }[];
  lectures: { className: string; date: string }[];
}

export interface WeekStats {
  start: string;
  end: string;
  applied: string[];
  statusChanges: { name: string; date: string; change: string; kind: string }[];
  interviews: string[]; // apps that moved to interviewing this week
  tasksDone: number;
  tasksByNote: [string, number][];
  projects: string[];
  lectures: [string, number][];
}

const within = (d: string | undefined, start: string, end: string) => !!d && d.slice(0, 10) >= start && d.slice(0, 10) <= end;

/** Dated lines in a timeline/log: "- 2026-12-03: status applied → rejected". */
export function datedLines(text: string): { date: string; text: string }[] {
  return text
    .split("\n")
    .map((l) => l.match(/^\s*[-*]\s*(\d{4}-\d{2}-\d{2})\s*:?\s*(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ date: m[1], text: m[2].trim() }));
}

/** ✅ dates from completed task lines. */
export function doneDates(content: string): string[] {
  return content
    .split("\n")
    .filter((l) => /^\s*[-*+] \[[xX]\]/.test(l))
    .map((l) => l.match(/✅️?\s*(\d{4}-\d{2}-\d{2})/u)?.[1])
    .filter((d): d is string => !!d);
}

/** What kind of status change a timeline line describes, or null if it isn't one. */
export function changeKind(text: string): string | null {
  const t = text.toLowerCase();
  const target = t.match(/(?:→|->)\s*([a-z-]+)/)?.[1];
  if (target) return target;
  if (/\bno interview|not.*interview/.test(t)) return null;
  for (const [kind, re] of [
    ["offer", /\boffer\b/],
    ["interviewing", /interview|phone screen|assessment/],
    ["rejected", /reject|not moving forward|declined by/],
    ["withdrawn", /withdr|\bdeclined\b/],
    ["ghosted", /ghost/],
  ] as const)
    if (re.test(t)) return kind;
  return /\bstatus\b|\bmarked\b/.test(t) ? "other" : null;
}

export function weekStats(input: WeekInput, start: string, end: string): WeekStats {
  const applied = input.applications.filter((a) => within(a.applied, start, end)).map((a) => a.name).sort();
  const statusChanges: WeekStats["statusChanges"] = [];
  const interviews = new Set<string>();
  for (const a of input.applications) {
    for (const l of datedLines(a.timeline)) {
      if (!within(l.date, start, end)) continue;
      const kind = changeKind(l.text);
      if (!kind) continue;
      statusChanges.push({ name: a.name, date: l.date, change: l.text.replace(/^status:?\s*/i, ""), kind });
      if (kind === "interviewing") interviews.add(a.name);
    }
  }
  statusChanges.sort((x, y) => x.date.localeCompare(y.date) || x.name.localeCompare(y.name));
  const tasksByNote = input.doneTasks
    .map((t) => [t.path.split("/").pop()!.replace(/\.md$/, ""), t.dates.filter((d) => within(d, start, end)).length] as [string, number])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const projects = input.projects
    .filter((p) => p.logDates.some((d) => within(d, start, end)) || within(p.lastPush, start, end))
    .map((p) => p.name)
    .sort();
  const lectureCounts = new Map<string, number>();
  for (const l of input.lectures) if (within(l.date, start, end)) lectureCounts.set(l.className, (lectureCounts.get(l.className) ?? 0) + 1);
  return {
    start,
    end,
    applied,
    statusChanges,
    interviews: [...interviews].sort(),
    tasksDone: tasksByNote.reduce((n, [, c]) => n + c, 0),
    tasksByNote,
    projects,
    lectures: [...lectureCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}

const links = (names: string[], max = 12) =>
  names.length ? names.slice(0, max).map((n) => `[[${n}]]`).join(", ") + (names.length > max ? ` and ${names.length - max} more` : "") : "none";

/** Body of the auto-generated weekly stats section. */
export function weekStatsMarkdown(s: WeekStats, generated: string): string {
  const out = [
    `*${s.start} → ${s.end} · updated ${generated} by Claude-Obsidian. Re-run "Update weekly review stats" to refresh.*`,
    "",
    "| | This week |",
    "| --- | ---: |",
    `| Applications sent | ${s.applied.length} |`,
    `| Status changes | ${s.statusChanges.length} |`,
    `| New interviews | ${s.interviews.length} |`,
    `| Tasks completed | ${s.tasksDone} |`,
    `| Projects worked on | ${s.projects.length} |`,
    `| Lecture notes | ${s.lectures.reduce((n, [, c]) => n + c, 0)} |`,
    "",
    `**Applied:** ${links(s.applied)}`,
  ];
  if (s.statusChanges.length) {
    const kinds = new Map<string, number>();
    for (const c of s.statusChanges) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
    out.push("", `**Status changes:** ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
    // List the interesting ones individually; ghosting is usually a bulk clean-up.
    const notable = s.statusChanges.filter((c) => c.kind !== "ghosted");
    for (const c of notable.slice(0, 15)) out.push(`- ${c.date} [[${c.name}]]: ${c.change}`);
    if (notable.length > 15) out.push(`- …and ${notable.length - 15} more`);
  }
  if (s.interviews.length) out.push("", `**Interviews:** ${links(s.interviews)}`);
  if (s.tasksByNote.length) out.push("", `**Tasks done by note:** ${s.tasksByNote.slice(0, 8).map(([n, c]) => `[[${n}]] (${c})`).join(", ")}`);
  out.push("", `**Projects:** ${links(s.projects)}`);
  if (s.lectures.length) out.push("", `**Classes:** ${s.lectures.map(([n, c]) => `${n} (${c})`).join(", ")}`);
  return out.join("\n");
}
