import { test } from "node:test";
import assert from "node:assert/strict";
import { countTasks, groupProjects } from "../src/lib/projects";

test("countTasks ignores cancelled and forwarded", () => {
  assert.deepEqual(countTasks([" ", "x", "X", "-", ">", " "]), { done: 2, total: 4 });
});

test("groups by status order, case-insensitive, unknown to Other, hidden dropped", () => {
  const groups = groupProjects(
    [
      { path: "a.md", name: "A", status: "active", priority: "low", taskMarks: ["x", " "] },
      { path: "b.md", name: "B", status: "Active", priority: "high", taskMarks: [" "] },
      { path: "c.md", name: "C", status: "shipped", taskMarks: ["x"] },
      { path: "d.md", name: "D", status: "someday", taskMarks: [] },
      { path: "e.md", name: "E", taskMarks: [] },
    ],
    ["Active", "Blocked", "Shipped"],
    ["Shipped"]
  );
  assert.deepEqual(groups.map((g) => g.status), ["Active", "Other"]);
  assert.deepEqual(groups[0].cards.map((c) => [c.name, c.percent]), [["B", 0], ["A", 50]]);
  assert.equal(groups[1].cards.length, 2);
});

import { detectProjectSettings } from "../src/lib/projects";

test("detects folder and orders statuses like the owner's vault", () => {
  const notes = [
    { path: "03 Projects/A.md", type: "project", status: "completed" },
    { path: "03 Projects/B.md", type: "project", status: "active" },
    { path: "03 Projects/C.md", type: "Project", status: "paused" },
    { path: "Other/D.md", type: "project", status: "active" },
    { path: "03 Projects/Index.md", type: "dashboard" },
  ];
  assert.deepEqual(detectProjectSettings(notes), { folder: "03 Projects", statuses: ["active", "paused", "completed"] });
  assert.equal(detectProjectSettings([{ path: "x.md", type: "class" }]), null);
});
