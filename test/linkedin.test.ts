import { test } from "node:test";
import assert from "node:assert/strict";
import { draftNote, fullPost, parseDraft, plainBody, postContext, redact, tidyPost } from "../src/lib/linkedin";

const note = `---
type: project
status: active
salary: 70000
contact: jane@acme.com
link: https://jobs.example.com/123
area: data-analytics
---
# Churn analysis
Built with [[Python Notes|Python]] and [[SQL]]. Call me at (404) 555-1234 or me@school.edu.
![[chart.png]]
\`\`\`dataview
TABLE file.name
\`\`\`
<% tp.date.now() %>
%% private comment %%
## Findings
Churn is 12% higher on monthly plans.
`;

test("postContext keeps safe properties, drops private ones, cleans Obsidian syntax and redacts contacts", () => {
  const ctx = postContext("Churn analysis", { type: "project", status: "active", salary: 70000, contact: "jane@acme.com", link: "x", area: "data-analytics" }, note, {
    about: "Data analytics student",
  });
  assert.match(ctx, /^ABOUT THE AUTHOR: Data analytics student\n\nNOTE TITLE: Churn analysis\ntype: project\nstatus: active\narea: data-analytics/);
  for (const bad of ["70000", "jane@acme.com", "me@school.edu", "555-1234", "jobs.example.com", "chart.png", "dataview", "tp.date", "private comment"]) {
    assert.ok(!ctx.includes(bad), `should not contain ${bad}`);
  }
  assert.match(ctx, /Built with Python and SQL\./);
  assert.match(ctx, /\[email removed\]/);
  assert.match(ctx, /\[phone removed\]/);
  assert.match(ctx, /Churn is 12% higher/);
});

test("postContext uses only the selection when there is one", () => {
  const ctx = postContext("Churn analysis", {}, note, { selection: "Just this part." });
  assert.match(ctx, /SELECTED TEXT:\nJust this part\.$/);
  assert.ok(!ctx.includes("Findings"));
});

test("postContext truncates to the budget", () => {
  const ctx = postContext("Big", {}, "x".repeat(500), { budget: 100 });
  assert.ok(ctx.endsWith("[…truncated]"));
  assert.ok(ctx.length < 120);
});

test("redact leaves years, percentages and normal numbers alone", () => {
  assert.equal(redact("In 2026 we cut 12% of 1,200 rows in 3 days"), "In 2026 we cut 12% of 1,200 rows in 3 days");
  assert.equal(redact("+1 404-555-1234"), "[phone removed]");
});

test("plainBody resolves wikilinks and drops embeds and queries", () => {
  assert.equal(plainBody("See [[Note#Heading]] and [[A|alias]] ![[img.png]]"), "See Note and alias");
});

test("parseDraft reads JSON, normalizes hashtags and caps lists", () => {
  const d = parseDraft('```json\n{"post": "Line one — and more.\\n\\n\\n\\nLine two.", "hooks": ["a", "b", "c", "d"], "hashtags": ["DataAnalytics", "#SQL", "#sql ", "Data Viz", "Extra"]}\n```');
  assert.equal(d.post, "Line one, and more.\n\nLine two.");
  assert.deepEqual(d.hooks, ["a", "b", "c"]);
  assert.deepEqual(d.hashtags, ["#DataAnalytics", "#SQL", "#DataViz"]);
});

test("parseDraft falls back to plain text when the reply isn't JSON", () => {
  const d = parseDraft("Just a post with {braces that are not json}");
  assert.equal(d.post, "Just a post with {braces that are not json}");
  assert.deepEqual(d.hooks, []);
});

test("fullPost appends hashtags on their own line", () => {
  assert.equal(fullPost({ post: "Hi", hooks: [], hashtags: ["#A", "#B"] }), "Hi\n\n#A #B");
  assert.equal(fullPost({ post: "Hi", hooks: [], hashtags: [] }), "Hi");
});

test("tidyPost collapses blank runs and trailing spaces", () => {
  assert.equal(tidyPost("a  \n\n\n\nb\r\n"), "a\n\nb");
});

test("draftNote has frontmatter, post, hooks, checklist and warnings when needed", () => {
  const long = "x".repeat(250);
  const md = draftNote("Churn analysis", "project", { post: `${long}\n\nResult: [add the result]`, hooks: ["Hook A"], hashtags: ["#Data"] }, "2026-12-09");
  assert.match(md, /^---\ntype: linkedin-draft\nsource: "\[\[Churn analysis\]\]"\nstyle: Project showcase\nstatus: draft\ncreated: 2026-12-09\nchars: \d+\n---/);
  assert.match(md, /## Post\nx+\n\nResult: \[add the result\]\n\n#Data/);
  assert.match(md, /- Hook A/);
  assert.match(md, /\[!tip\] The first line is 250 characters/);
  assert.match(md, /\[!todo\] Fill in the \[placeholders\]/);
  assert.ok(!md.includes("[!warning]"));
  const huge = draftNote("N", "auto", { post: "y".repeat(3100), hooks: [], hashtags: [] }, "2026-12-09");
  assert.match(huge, /\[!warning\] 3100 characters/);
  assert.match(huge, /- \(none\)/);
});
