// Pure helpers for the portfolio README generator.
import { sectionText, splitFrontmatter } from "./sections";

/**
 * Prompt context from a project note: key properties, then Goal / Details / GitHub sections,
 * the most recent Log lines, and any other text, within `budget` characters.
 */
export function projectContext(name: string, fm: Record<string, unknown>, content: string, budget = 14000): string {
  const { body } = splitFrontmatter(content);
  const props = ["area", "status", "repo", "folder", "tags"]
    .filter((k) => fm[k] !== undefined && fm[k] !== null && fm[k] !== "")
    .map((k) => `${k}: ${Array.isArray(fm[k]) ? (fm[k] as unknown[]).join(", ") : fm[k]}`);
  const parts = [`Project: ${name}`, ...props];
  const used = new Set<string>();
  for (const h of ["## Goal", "## Details", "## GitHub"]) {
    const t = sectionText(body, h);
    if (t) {
      parts.push("", h, t);
      used.add(h);
    }
  }
  const log = sectionText(body, "## Log");
  if (log) {
    used.add("## Log");
    const lines = log.split("\n").filter((l) => l.trim());
    parts.push("", "## Log (most recent)", ...lines.slice(-25));
  }
  // Anything else in the note that isn't one of the sections above.
  const rest = body
    .split(/^(?=## )/m)
    .filter((chunk) => {
      const h = chunk.split("\n")[0].trim();
      return !h.startsWith("## ") || !used.has(h);
    })
    .join("")
    .trim();
  if (rest) parts.push("", "## Other notes", rest);
  const text = parts.join("\n");
  return text.length > budget ? text.slice(0, budget) + "\n[…truncated]" : text;
}

/** The saved README note: frontmatter linking back to the project, then the README itself. */
export function readmeNote(project: string, readme: string, date: string): string {
  return `---\ntype: readme\nproject: "[[${project}]]"\ncreated: ${date}\n---\n${readme.trim()}\n`;
}
