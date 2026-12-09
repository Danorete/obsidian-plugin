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
