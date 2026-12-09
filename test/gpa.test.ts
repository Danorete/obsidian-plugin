import { test } from "node:test";
import assert from "node:assert/strict";
import { computeGpa, gradePoints, neededOnFinal, neededTermGpa, termKey, toClass } from "../src/lib/gpa";

test("gradePoints handles letters, percentages and non-GPA grades", () => {
  assert.equal(gradePoints("B+"), 3.3);
  assert.equal(gradePoints(" a- "), 3.7);
  assert.equal(gradePoints("A+", 4.3), 4.3);
  assert.equal(gradePoints("92"), 4);
  assert.equal(gradePoints("78%"), 2);
  for (const g of ["", "W", "P", "IP", null, "xyz"]) assert.equal(gradePoints(g), null);
});

test("termKey orders seasons within a year", () => {
  const terms = ["Fall 2025", "Summer 2025", "Spring 2026", "Fall 2023", "No term", "FA24"];
  assert.deepEqual([...terms].sort((a, b) => termKey(a) - termKey(b)), ["Fall 2023", "FA24", "Summer 2025", "Fall 2025", "Spring 2026", "No term"]);
});

test("computeGpa weights by credits, skips dropped/planned, flags missing grades", () => {
  const classes = [
    toClass("C/A.md", { term: "Fall 2025", status: "completed", grade: "A", credits: 4 }),
    toClass("C/B.md", { term: "Fall 2025", status: "completed", grade: "C" }), // 3 credits default
    toClass("C/C.md", { term: "Spring 2026", status: "completed", grade: "" }),
    toClass("C/D.md", { term: "Spring 2026", status: "completed", grade: "W" }),
    toClass("C/E.md", { term: "Fall 2026", status: "active" }),
    toClass("C/F.md", { term: "Fall 2026", status: "dropped", grade: "F" }),
  ];
  const r = computeGpa(classes);
  assert.equal(r.terms[0].gpa, 3.14); // (16 + 6) / 7
  assert.equal(r.cumulative, 3.14);
  assert.equal(r.gpaCredits, 7);
  assert.equal(r.earnedCredits, 10); // A, B, and ungraded C; not W
  assert.deepEqual(r.missingGrades.map((c) => c.name), ["C"]);
  assert.deepEqual(r.inProgress.map((c) => c.name), ["E"]);
  assert.deepEqual(r.terms.map((t) => t.term), ["Fall 2025", "Spring 2026", "Fall 2026"]);
});

test("neededOnFinal and neededTermGpa", () => {
  assert.equal(neededOnFinal(85, 30, 90), 101.67);
  assert.equal(neededOnFinal(85, 25, 80), 65);
  assert.equal(neededOnFinal(85, 0, 80), null);
  const r = computeGpa([toClass("a.md", { term: "Fall 2025", status: "completed", grade: "B", credits: 30 })]);
  assert.equal(neededTermGpa(r, 3.5, 15), 4.5);
});
