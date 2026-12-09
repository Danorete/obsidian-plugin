import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyCleaned, chunkText, cleanModelOutput, composeCleaned, droppedWords, wordRetention } from "../src/lib/cleanup";

const raw = "so today we talk about regression. linear regression fits a line. the slope is beta one and intercept is beta zero. homework due friday";

test("wordRetention is 1 for a faithful restructure and drops when content is lost", () => {
  const good = "## Linear regression\n- Fits a line\n- Slope: beta one; intercept: beta zero\n\n> Homework due Friday (talk today)";
  assert.ok(wordRetention(raw, good) >= 0.9);
  const lossy = "## Regression\n- Fits a line";
  assert.ok(wordRetention(raw, lossy) < 0.6);
  assert.deepEqual(droppedWords(raw, lossy).slice(0, 2), ["intercept", "homework"]);
});

test("chunkText keeps chunks under the limit and loses nothing", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} has some words in it. Another sentence here.`).join("\n\n");
  const chunks = chunkText(text, 300);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 300));
  assert.equal(chunks.join(" ").replace(/\s+/g, " "), text.replace(/\s+/g, " "));
  assert.deepEqual(chunkText("short", 300), ["short"]);
  assert.ok(chunkText("x".repeat(1000), 300).every((c) => c.length <= 300));
});

test("cleanModelOutput strips fences and echoed frontmatter", () => {
  assert.equal(cleanModelOutput("```markdown\n---\na: 1\n---\n## Hi\n```"), "## Hi");
});

test("composeCleaned keeps frontmatter and optionally folds the raw text", () => {
  const out = composeCleaned("---\ntype: lecture\n---\n", "## Notes\n- a", "line one\n\nline two", true);
  assert.match(out, /^---\ntype: lecture\n---\n## Notes/);
  assert.match(out, /> \[!quote\]- Raw text \(before cleanup\)\n> line one\n>\n> line two/);
  assert.ok(alreadyCleaned(out));
  assert.ok(!composeCleaned("", "## N", "raw", false).includes("Raw text"));
});
