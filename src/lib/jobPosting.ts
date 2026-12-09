// Pure helpers for turning an AI-parsed job posting into an application note.
import { safeFileName, yamlValue } from "./github";

export interface PostingResult {
  company: string;
  role: string;
  location: string | null;
  salary: string | null;
  deadline: string | null;
  summary: string[];
  required_skills: string[];
  competencies: string[];
  fit: number | null;
  fit_reasons: string[];
  matched_skills: string[];
  missing_skills: string[];
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);
const s = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === "" || String(v) === "null" ? null : String(v).trim());

/** Validates/cleans the model's JSON. Competencies are limited to the known vocabulary. */
export function normalizePosting(raw: Record<string, unknown>, vocab: string[]): PostingResult {
  const fit = Math.round(Number(raw.fit));
  const vocabSet = new Set(vocab.map((v) => v.toLowerCase()));
  const deadline = s(raw.deadline);
  return {
    company: s(raw.company) ?? "Unknown company",
    role: s(raw.role) ?? "Unknown role",
    location: s(raw.location),
    salary: s(raw.salary),
    deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    summary: arr(raw.summary).slice(0, 5),
    required_skills: arr(raw.required_skills).slice(0, 15),
    competencies: arr(raw.competencies).map((c) => c.toLowerCase()).filter((c) => !vocabSet.size || vocabSet.has(c)),
    fit: fit >= 1 && fit <= 5 ? fit : null,
    fit_reasons: arr(raw.fit_reasons).slice(0, 4),
    matched_skills: arr(raw.matched_skills),
    missing_skills: arr(raw.missing_skills),
  };
}

const yamlList = (key: string, items: string[]) =>
  items.length ? `${key}:\n${items.map((i) => `  - ${JSON.stringify(i)}`).join("\n")}` : `${key}: []`;

/** Body of the "## Fit" section. Skill names that match skill notes become links. */
export function fitSection(r: PostingResult, skillNotes: string[]): string {
  const notes = new Set(skillNotes);
  const link = (x: string) => (notes.has(x) ? `[[${x}]]` : x);
  const lines = [`**Fit: ${r.fit ?? "?"}/5**`, ""];
  r.fit_reasons.forEach((x) => lines.push(`- ${x}`));
  if (r.matched_skills.length) lines.push("", `**Matched skills:** ${r.matched_skills.map(link).join(", ")}`);
  if (r.missing_skills.length) lines.push(`**Gaps:** ${r.missing_skills.join(", ")}`);
  if (r.competencies.length) lines.push(`**Competencies to show:** ${r.competencies.join(", ")}`);
  return lines.join("\n");
}

export interface NoteOptions {
  link: string;
  source: string;
  today: string;
  posting: string;
  skillNotes: string[];
}

/** A new application note in the same shape as the vault's Job Application template. */
export function buildApplicationNote(r: PostingResult, o: NoteOptions): { fileName: string; content: string } {
  const fm = [
    "---",
    'type: "application"',
    `company: ${JSON.stringify(r.company)}`,
    `role: ${JSON.stringify(r.role)}`,
    'status: "wishlist"',
    "applied:",
    "materials_prepared:",
    `location: ${r.location ? JSON.stringify(r.location) : ""}`.trimEnd(),
    `link: ${o.link ? JSON.stringify(o.link) : ""}`.trimEnd(),
    "contact:",
    "next_step:",
    "next_step_date:",
    `deadline: ${r.deadline ?? ""}`.trimEnd(),
    `source: ${o.source ? yamlValue(o.source) : ""}`.trimEnd(),
    `salary: ${r.salary ? JSON.stringify(r.salary) : ""}`.trimEnd(),
    "last_contact:",
    "stage:",
    "priority:",
    `fit: ${r.fit ?? ""}`.trimEnd(),
    "follow_up: false",
    yamlList("required_skills", r.required_skills),
    yamlList("competencies", r.competencies),
    "tags:",
    '  - "job-search"',
    '  - "application"',
    `created: "${o.today}"`,
    "---",
  ].join("\n");

  const quotedPosting = o.posting.trim().split("\n").map((l) => `> ${l}`).join("\n");
  const body = [
    `# ${r.company} - ${r.role}`,
    "",
    "## Materials",
    "- ",
    "",
    "## Job description",
    ...r.summary.map((x) => `- ${x}`),
    ...(o.link ? [`- Posting: ${o.link}`] : []),
    "",
    "> [!quote]- Full posting",
    quotedPosting,
    "",
    "## Fit",
    fitSection(r, o.skillNotes),
    "",
    "## Timeline",
    `- ${o.today}: saved posting (fit ${r.fit ?? "?"}/5)`,
    "",
  ].join("\n");
  return { fileName: safeFileName(`${r.company} - ${r.role}`), content: `${fm}\n${body}` };
}
