import { test } from "node:test";
import assert from "node:assert/strict";
import { changeKind, datedLines, doneDates, weekStats, weekStatsMarkdown } from "../src/lib/weekly";

const input = {
  applications: [
    { name: "Acme - Analyst", applied: "2026-12-01", status: "applied", timeline: "- 2026-12-01: Applied\n- 2026-12-03: status applied → interviewing" },
    { name: "Beta - Intern", applied: "2026-11-20", status: "rejected", timeline: "- 2026-12-05: status applied → rejected\n- 2026-11-21: note" },
    { name: "Gamma", applied: "2026-12-08", status: "applied", timeline: "" },
  ],
  doneTasks: [
    { path: "01 Daily/2026-12-02.md", dates: ["2026-12-02", "2026-12-02", "2026-11-25"] },
    { path: "03 Projects/Site.md", dates: ["2026-12-06"] },
  ],
  projects: [
    { name: "Site", logDates: ["2026-12-04"] },
    { name: "Old", logDates: ["2026-10-01"], lastPush: "2026-12-02T10:00:00Z" },
    { name: "Idle", logDates: [] },
  ],
  lectures: [
    { className: "CIS 3300", date: "2026-12-01" },
    { className: "CIS 3300", date: "2026-12-03" },
    { className: "MATH 1113", date: "2026-11-01" },
  ],
};

test("weekStats counts only things inside the week", () => {
  const s = weekStats(input, "2026-11-30", "2026-12-06");
  assert.deepEqual(s.applied, ["Acme - Analyst"]);
  assert.deepEqual(s.statusChanges.map((c) => [c.date, c.name]), [["2026-12-03", "Acme - Analyst"], ["2026-12-05", "Beta - Intern"]]);
  assert.deepEqual(s.interviews, ["Acme - Analyst"]);
  assert.equal(s.tasksDone, 3);
  assert.deepEqual(s.tasksByNote, [["2026-12-02", 2], ["Site", 1]]);
  assert.deepEqual(s.projects, ["Old", "Site"]);
  assert.deepEqual(s.lectures, [["CIS 3300", 2]]);
});

test("markdown summary has a table and links", () => {
  const md = weekStatsMarkdown(weekStats(input, "2026-11-30", "2026-12-06"), "2026-12-09");
  assert.match(md, /\| Applications sent \| 1 \|/);
  assert.match(md, /- 2026-12-03 \[\[Acme - Analyst\]\]: applied → interviewing/);
  assert.match(md, /\*\*Classes:\*\* CIS 3300 \(2\)/);
});

test("helpers parse dated lines and done dates", () => {
  assert.deepEqual(datedLines("- 2026-12-01: hi\ntext\n* 2026-12-02 bye"), [{ date: "2026-12-01", text: "hi" }, { date: "2026-12-02", text: "bye" }]);
  assert.deepEqual(doneDates("- [x] a ✅ 2026-12-01\n- [ ] b ✅ 2026-12-02\n- [X] c"), ["2026-12-01"]);
});

test("changeKind reads arrows and the vault's own wording", () => {
  assert.equal(changeKind("status applied → interviewing"), "interviewing");
  assert.equal(changeKind("marked ghosted, no update in 60 days"), "ghosted");
  assert.equal(changeKind("declined on Handshake"), "withdrawn");
  assert.equal(changeKind("phone screen scheduled"), "interviewing");
  assert.equal(changeKind("applied"), null);
  assert.equal(changeKind("replied to onboarding email"), null);
});

test("ghosted changes are counted but not listed one by one", () => {
  const md = weekStatsMarkdown(
    weekStats({ ...input, applications: [{ name: "Z", applied: "", status: "ghosted", timeline: "- 2026-12-05: marked ghosted" }, ...input.applications] }, "2026-11-30", "2026-12-06"),
    "x"
  );
  assert.match(md, /\*\*Status changes:\*\* (ghosted 1 · interviewing 1 · rejected 1|interviewing 1 · ghosted 1|.*ghosted 1.*)/);
  assert.ok(!md.includes("[[Z]]: marked ghosted"));
});
