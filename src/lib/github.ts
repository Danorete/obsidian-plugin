// Pure helpers for the GitHub note generator.

export type GitHubTarget =
  | { kind: "repo"; owner: string; repo: string }
  | { kind: "pull" | "issue"; owner: string; repo: string; number: number };

/** Accepts github.com URLs (repo, /pull/N, /issues/N) or the short form owner/repo[#N]. */
export function parseGitHubUrl(input: string): GitHubTarget {
  const s = input.trim().replace(/\.git$/, "").replace(/[?#].*$/, (m) => (/^#\d+$/.test(m) ? m : ""));
  const short = s.match(/^([\w.-]+)\/([\w.-]+)(?:#(\d+))?$/);
  if (short) {
    const [, owner, repo, num] = short;
    return num ? { kind: "issue", owner, repo, number: Number(num) } : { kind: "repo", owner, repo };
  }
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(pull|pulls|issues)\/(\d+))?/i);
  if (!m) throw new Error("That doesn't look like a GitHub repository, pull request or issue URL.");
  const [, owner, repo, type, num] = m;
  if (!type) return { kind: "repo", owner, repo };
  return { kind: type.toLowerCase().startsWith("pull") ? "pull" : "issue", owner, repo, number: Number(num) };
}

/** Replaces {{name}} placeholders. Unknown placeholders become empty strings. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key] ?? "");
}

/** Makes a string safe to use as an Obsidian file name. */
export function safeFileName(name: string, max = 100): string {
  const cleaned = name.replace(/[\\/:*?"<>|#^[\]]/g, "-").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, max).trim() || "Untitled";
}

/** Quotes a value for YAML frontmatter when needed. */
export function yamlValue(v: string): string {
  return /^[\w./@-][\w ./@:-]*$/.test(v) && !/:\s/.test(v) ? v : JSON.stringify(v);
}

export const DEFAULT_GITHUB_TEMPLATE = `---
url: {{url}}
repo: {{repo}}
type: {{type}}
status: {{status}}
created: {{created}}
imported: {{imported}}
tags: [github]
---
# {{title}}

{{details}}

## Description
{{description}}

## Review Notes
- 
`;

// ---------- Project note refresh (feature 2) ----------

export interface RepoSnapshot {
  fullName: string;
  url: string;
  pushedAt: string; // YYYY-MM-DD
  stars: number;
  forks: number;
  openIssues: number;
  archived: boolean;
  languages: Record<string, number>; // bytes per language
  commits: { date: string; message: string; sha: string; url: string }[];
  pulls: { number: number; title: string; url: string }[];
  today: string;
}

/** Language bytes → "Python 62%, TypeScript 30%" (top 4, ≥1%). */
export function languageSummary(langs: Record<string, number>): string {
  const total = Object.values(langs).reduce((a, b) => a + b, 0);
  if (!total) return "";
  return Object.entries(langs)
    .sort((a, b) => b[1] - a[1])
    .map(([l, n]) => [l, Math.round((n / total) * 100)] as const)
    .filter(([, pct]) => pct >= 1)
    .slice(0, 4)
    .map(([l, pct]) => `${l} ${pct}%`)
    .join(", ");
}

/** Body of the "## GitHub" section in a project note. */
export function formatGitHubSection(r: RepoSnapshot): string {
  const lines = [
    `- **Repo:** [${r.fullName}](${r.url})${r.archived ? " (archived)" : ""}`,
    `- **Last push:** ${r.pushedAt}`,
  ];
  const langs = languageSummary(r.languages);
  if (langs) lines.push(`- **Languages:** ${langs}`);
  lines.push(`- **Stars / forks / open issues:** ${r.stars} / ${r.forks} / ${r.openIssues}`);
  if (r.pulls.length) {
    lines.push(`- **Open PRs (${r.pulls.length}):** ` + r.pulls.slice(0, 5).map((p) => `[#${p.number} ${p.title}](${p.url})`).join(", "));
  }
  if (r.commits.length) {
    lines.push("", "**Recent commits**");
    for (const c of r.commits) {
      const msg = c.message.split("\n")[0].replace(/\|/g, "\\|").slice(0, 100);
      lines.push(`- ${c.date} — ${msg} ([${c.sha.slice(0, 7)}](${c.url}))`);
    }
  }
  lines.push("", `*Updated ${r.today} from GitHub.*`);
  return lines.join("\n");
}

/** Normalizes a repo reference for comparison: "https://github.com/A/B.git" → "a/b". */
export function repoKey(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const t = parseGitHubUrl(v);
    return `${t.owner}/${t.repo}`.toLowerCase();
  } catch (_) {
    return null;
  }
}
