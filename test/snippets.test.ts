import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSnippets } from "../src/lib/snippets";

test("extracts code blocks with language, heading and line", () => {
  const md = "# SQL\n## Joins\n```sql\nSELECT *\nFROM a\n```\ntext\n```\nplain\n```\n```dataview\nLIST\n```";
  const s = extractSnippets(md, "n.md");
  assert.equal(s.length, 2);
  assert.deepEqual(s[0], { lang: "sql", code: "SELECT *\nFROM a", path: "n.md", heading: "Joins", line: 2 });
  assert.equal(s[1].lang, "text");
});

test("minLines filter", () => {
  assert.equal(extractSnippets("```py\nx=1\n```", "n.md", 2).length, 0);
});
