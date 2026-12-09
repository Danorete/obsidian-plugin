// Pure helpers for "AI: Draft LinkedIn post from this note".
import { splitFrontmatter } from "./sections";

export interface PostStyle {
  label: string;
  desc: string;
  guidance: string;
}

export const POST_STYLES: Record<string, PostStyle> = {
  auto: {
    label: "Let the AI pick",
    desc: "Chooses the best angle for this note",
    guidance: "Pick whichever angle fits the note best: project showcase, lesson learned, milestone, or tips.",
  },
  project: {
    label: "Project showcase",
    desc: "What you built, how, and what you found",
    guidance:
      "Project showcase: open with the question or result, then the problem, what you did (tools in plain words), the most interesting finding with its number, and what you'd do next.",
  },
  lesson: {
    label: "Lesson learned",
    desc: "A mistake, surprise or insight and what it taught you",
    guidance:
      "Lesson learned: open with the surprising moment or mistake, tell the short story, then the lesson in one plain sentence and how you'll apply it.",
  },
  milestone: {
    label: "Milestone / news",
    desc: "Offer, internship, certification, finished course",
    guidance:
      "Milestone: share the news in the first line, thank people or groups only if the note names them publicly, say what you learned getting there and what's next. Humble, not bragging.",
  },
  tips: {
    label: "Tips list",
    desc: "3-5 practical tips from what you learned",
    guidance:
      "Tips list: one-line hook naming who it's for, then 3-5 numbered tips, each one line with a concrete example from the note, then a closing question.",
  },
};

export interface PostDraft {
  post: string;
  hooks: string[];
  hashtags: string[];
}

/** Properties that must never be sent to the model or posted. */
const PRIVATE_PROPS = new Set(["salary", "pay", "contact", "email", "phone", "address", "link", "url"]);
const CONTEXT_PROPS = ["type", "status", "company", "role", "class", "topic", "area", "org", "year", "metric", "tags"];

/** Masks emails and phone numbers, so they're never sent to the model or posted. */
export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email removed]")
    .replace(/(?<!\d)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g, "[phone removed]");
}

/** Strips things that only make sense inside Obsidian: code-fenced queries, embeds, templater tags, link syntax. */
export function plainBody(body: string): string {
  return body
    .replace(/```(?:dataview|dataviewjs|tasks|base|query)[\s\S]*?```/g, "")
    .replace(/<%[\s\S]*?%>/g, "")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]#|]+)(#[^\]]*)?\]\]/g, "$1")
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Builds the prompt context: title, a few safe properties, and the note text (or only the selection). */
export function postContext(
  title: string,
  fm: Record<string, unknown>,
  content: string,
  opts: { selection?: string; about?: string; budget?: number } = {}
): string {
  const budget = opts.budget ?? 12000;
  const props = CONTEXT_PROPS.filter((k) => !PRIVATE_PROPS.has(k) && fm[k] !== undefined && fm[k] !== null && fm[k] !== "").map(
    (k) => `${k}: ${Array.isArray(fm[k]) ? (fm[k] as unknown[]).join(", ") : String(fm[k])}`
  );
  const source = opts.selection?.trim() ? opts.selection : splitFrontmatter(content).body;
  const parts = [];
  if (opts.about?.trim()) parts.push(`ABOUT THE AUTHOR: ${opts.about.trim()}`, "");
  parts.push(`NOTE TITLE: ${title}`, ...props, "", opts.selection?.trim() ? "SELECTED TEXT:" : "NOTE:", plainBody(source));
  const text = redact(parts.join("\n"));
  return text.length > budget ? text.slice(0, budget) + "\n[…truncated]" : text;
}

function normalizeTag(t: string): string {
  const core = t.replace(/^#+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
  return core ? `#${core}` : "";
}

/** Parses the model reply ({post, hooks, hashtags}); falls back to treating the whole reply as the post. */
export function parseDraft(reply: string): PostDraft {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  let raw: Partial<Record<keyof PostDraft, unknown>> | null = null;
  if (start !== -1 && end > start) {
    try {
      raw = JSON.parse(reply.slice(start, end + 1));
    } catch {
      raw = null;
    }
  }
  if (!raw || typeof raw.post !== "string") {
    return { post: tidyPost(reply.replace(/^```\w*\n?|```$/g, "")), hooks: [], hashtags: [] };
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);
  const seen = new Set<string>();
  const hashtags = list(raw.hashtags)
    .map(normalizeTag)
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, 3);
  return { post: tidyPost(raw.post), hooks: list(raw.hooks).slice(0, 3), hashtags };
}

/** Trims, collapses blank runs, and swaps spaced em dashes (a common AI tell) for commas. */
export function tidyPost(post: string): string {
  return post
    .replace(/\r\n/g, "\n")
    .replace(/\s+—\s+/g, ", ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The full text to paste into LinkedIn: post, then hashtags on their own line. */
export function fullPost(d: PostDraft): string {
  return d.hashtags.length ? `${d.post}\n\n${d.hashtags.join(" ")}` : d.post;
}

export const LINKEDIN_LIMIT = 3000;
/** Roughly where LinkedIn cuts the post with "…see more". */
export const FOLD = 210;

export function draftNote(source: string, styleId: string, d: PostDraft, date: string): string {
  const text = fullPost(d);
  const style = POST_STYLES[styleId]?.label ?? styleId;
  const warnings: string[] = [];
  if (text.length > LINKEDIN_LIMIT) warnings.push(`> [!warning] ${text.length} characters, which is over LinkedIn's ${LINKEDIN_LIMIT} limit. Cut it down before posting.`);
  const firstLine = d.post.split("\n")[0] ?? "";
  if (firstLine.length > FOLD) warnings.push(`> [!tip] The first line is ${firstLine.length} characters. LinkedIn shows about ${FOLD} before "see more", so a shorter hook gets more clicks.`);
  if (/\[[^\]]*(add|insert|fill)[^\]]*\]/i.test(text)) warnings.push("> [!todo] Fill in the [placeholders] before posting. The AI left them where the note didn't have the facts.");
  const hooks = d.hooks.length ? d.hooks.map((h) => `- ${h}`).join("\n") : "- (none)";
  return `---
type: linkedin-draft
source: "[[${source}]]"
style: ${style}
status: draft
created: ${date}
chars: ${text.length}
---
# LinkedIn draft: ${source}

${warnings.length ? warnings.join("\n\n") + "\n\n" : ""}## Post
${text}

## Other opening lines to try
${hooks}

## Before posting
- [ ] Read it out loud. Does it sound like you?
- [ ] Every fact and number is true
- [ ] No private details (pay, recruiter names, internal company info)
- [ ] Add an image: a chart, screenshot or photo gets more reach
- [ ] Put links in the first comment, not the post
`;
}
