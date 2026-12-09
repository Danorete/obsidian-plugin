import { test } from "node:test";
import assert from "node:assert/strict";
import { appendToSection, replaceSection, sectionText, splitFrontmatter } from "../src/lib/sections";
import { addDays, daysBetween, parseDate } from "../src/lib/dates";

const note = "# T\n\n## Timeline\n- a\n\n## Notes\nx\n";

test("sectionText", () => {
  assert.equal(sectionText(note, "## Timeline"), "- a");
  assert.equal(sectionText(note, "## Missing"), "");
});

test("appendToSection inserts after last line, creates when missing", () => {
  assert.equal(appendToSection(note, "## Timeline", ["- b"]), "# T\n\n## Timeline\n- a\n- b\n\n## Notes\nx\n");
  assert.equal(appendToSection("# T", "## Log", ["- c"]), "# T\n\n## Log\n- c\n");
});

test("replaceSection replaces body or inserts before another heading", () => {
  assert.equal(replaceSection(note, "## Timeline", "- z"), "# T\n\n## Timeline\n- z\n\n## Notes\nx\n");
  assert.equal(replaceSection(note, "## GitHub", "- g", "## Notes"), "# T\n\n## Timeline\n- a\n\n## GitHub\n- g\n\n## Notes\nx\n");
});

test("splitFrontmatter", () => {
  assert.deepEqual(splitFrontmatter("---\na: 1\n---\nbody"), { frontmatter: "---\na: 1\n---\n", body: "body" });
});

test("dates", () => {
  assert.equal(daysBetween(parseDate("2026-12-01")!, parseDate("2026-12-09")!), 8);
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(parseDate(""), null);
});
