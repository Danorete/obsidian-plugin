import { test } from "node:test";
import assert from "node:assert/strict";
import { gapReportMarkdown, inferCompetencies, storyGaps, toStory } from "../src/lib/stories";

const s = (name: string, comps: string[], strength: number | null, needs = false) =>
  toStory(`Stories/${name}.md`, { competencies: comps, strength, needs_details: needs });

test("storyGaps classifies gap / weak / ok and sorts by status then demand", () => {
  const stories = [s("A", ["teamwork"], 4), s("B", ["sql"], 2), s("C", ["leadership"], 5, true)];
  const apps = [["teamwork", "sql", "excel"], ["SQL", "excel"], ["excel", "leadership"]];
  const rows = storyGaps(apps, stories);
  const by = Object.fromEntries(rows.map((r) => [r.competency, r]));
  assert.equal(by.excel.status, "gap");
  assert.equal(by.excel.demand, 3);
  assert.equal(by.sql.status, "weak");
  assert.equal(by.sql.demand, 2);
  assert.equal(by.leadership.status, "weak"); // only story needs details
  assert.equal(by.teamwork.status, "ok");
  assert.equal(rows[0].competency, "excel");
});

test("duplicate competencies in one application count once", () => {
  const rows = storyGaps([["sql", "sql"]], []);
  assert.equal(rows[0].demand, 1);
});

test("report flags untagged applications and lists write-next", () => {
  const empty = gapReportMarkdown(storyGaps([], [s("A", ["teamwork"], 4)]), 0, 1, "2026-12-09");
  assert.match(empty, /No applications have a `competencies`/);
  const md = gapReportMarkdown(storyGaps([["excel"]], []), 1, 0, "2026-12-09");
  assert.match(md, /\*\*Write next:\*\* excel/);
  assert.match(md, /\| excel \| 1 \| 0 \| – \| 🔴 gap \|/);
});

test("inferCompetencies matches slug words and cues in short role text", () => {
  const known = ["data-problem-solving", "relationships-service", "following-procedures", "ambiguity-decisions"];
  assert.deepEqual(inferCompetencies(known, "Customer Success Analyst"), ["data-problem-solving", "relationships-service"]);
  assert.deepEqual(inferCompetencies(known, "Compliance Intern"), ["following-procedures"]);
  assert.deepEqual(inferCompetencies(known, "Barista"), []);
});
