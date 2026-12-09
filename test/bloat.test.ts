import { test } from "node:test";
import assert from "node:assert/strict";
import { findBloat, renderBloatReport } from "../src/lib/bloat";

const note = (path: string, words: number, inlinks = 1, outlinks = 1) => ({ path, link: path.replace(/\.md$/, "").split("/").pop()!, words, inlinks, outlinks });

test("finds stubs, orphans and numbered copies", () => {
  const r = findBloat(
    [
      note("Study/SQL.md", 400),
      note("Study/SQL 2.md", 300),
      note("Study/Chapter 2.md", 300),
      note("Study/Tiny.md", 5),
      note("Loose.md", 200, 0, 0),
      note("Linked out only.md", 200, 0, 3),
    ],
    30
  );
  assert.deepEqual(r.copies.map((c) => [c.note.link, c.original.link]), [["SQL 2", "SQL"]]);
  assert.deepEqual(r.stubs.map((n) => n.link), ["Tiny"]);
  assert.deepEqual(r.orphans.map((n) => n.link), ["Loose"]);
  assert.equal(r.total, 6);
});

test("report lists each group with counts, and says so when the vault is clean", () => {
  const r = findBloat([note("A.md", 5), note("B.md", 100, 0, 0)], 30);
  const md = renderBloatReport(r, "2026-12-09 10:00");
  assert.ok(md.includes("2 notes checked"));
  assert.ok(md.includes("## Very short notes (1)\n- [[A]] — 5 words"));
  assert.ok(md.includes("## Notes with no links in or out (1)\n- [[B]]"));
  assert.ok(md.includes("## Numbered copies (0)\n_None._"));
});

import { countLinks } from "../src/lib/bloat";

test("countLinks ignores the report's own links and self-links", () => {
  const { inlinks, outlinks } = countLinks(
    { "Hub.md": { "A.md": 2, "Hub.md": 1 }, "Report.md": { "A.md": 1, "B.md": 1 }, "A.md": {} },
    ["Report.md"]
  );
  assert.equal(inlinks.get("A.md"), 1);
  assert.equal(inlinks.get("B.md"), undefined);
  assert.equal(outlinks.get("Hub.md"), 1);
  assert.equal(inlinks.get("Hub.md"), undefined);
});
