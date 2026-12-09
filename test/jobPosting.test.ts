import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApplicationNote, normalizePosting } from "../src/lib/jobPosting";

const raw = {
  company: "Acme", role: "Data Analyst", location: "Hybrid, Atlanta", salary: null, deadline: "soon",
  summary: ["Analyze sales data"], required_skills: ["SQL", "Power BI"], competencies: ["Ambiguity-Decisions", "made-up"],
  fit: "4", fit_reasons: ["Strong SQL"], matched_skills: ["SQL"], missing_skills: ["Power BI"],
};

test("normalizePosting cleans values and limits competencies to the vocabulary", () => {
  const r = normalizePosting(raw, ["ambiguity-decisions", "multitasking"]);
  assert.equal(r.deadline, null);
  assert.equal(r.fit, 4);
  assert.deepEqual(r.competencies, ["ambiguity-decisions"]);
  assert.equal(normalizePosting({ fit: 9 }, []).fit, null);
});

test("buildApplicationNote matches the vault's application schema", () => {
  const r = normalizePosting(raw, ["ambiguity-decisions"]);
  const { fileName, content } = buildApplicationNote(r, {
    link: "https://example.com/job", source: "LinkedIn", today: "2026-12-09", posting: "Line 1\nLine 2", skillNotes: ["SQL"],
  });
  assert.equal(fileName, "Acme - Data Analyst");
  for (const key of ["type", "company", "role", "status", "applied", "next_step_date", "follow_up", "fit", "created"])
    assert.match(content, new RegExp(`^${key}:`, "m"));
  assert.match(content, /^status: "wishlist"$/m);
  assert.match(content, /^required_skills:\n  - "SQL"\n  - "Power BI"$/m);
  assert.match(content, /\*\*Matched skills:\*\* \[\[SQL\]\]/);
  assert.match(content, /> \[!quote\]- Full posting\n> Line 1\n> Line 2/);
  assert.match(content, /## Timeline\n- 2026-12-09: saved posting \(fit 4\/5\)/);
});
