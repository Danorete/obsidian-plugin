import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStudyInput, examNoteMarkdown, linkTarget } from "../src/lib/examPrep";

test("linkTarget normalizes links, paths, aliases and lists", () => {
  assert.equal(linkTarget('"[[02 Classes/CIS 3730/CIS 3730 - Database|DB]]"'), "cis 3730 - database");
  assert.equal(linkTarget(["[[MATH 1113#Week 2]]"]), "math 1113");
  assert.equal(linkTarget(undefined), "");
});

test("buildStudyInput keeps everything under budget, oldest first", () => {
  const r = buildStudyInput(
    [
      { title: "L2", path: "b", date: "2026-02-01", text: "second" },
      { title: "L1", path: "a", date: "2026-01-01", text: "first" },
    ],
    1000
  );
  assert.equal(r.truncated, 0);
  assert.ok(r.text.indexOf("L1") < r.text.indexOf("L2"));
});

test("buildStudyInput shares the budget fairly, giving short notes all they need", () => {
  const short = { title: "S", path: "s", text: "x".repeat(100) };
  const long1 = { title: "A", path: "a", text: "a".repeat(5000) };
  const long2 = { title: "B", path: "b", text: "b".repeat(5000) };
  const r = buildStudyInput([short, long1, long2], 2100);
  assert.equal(r.truncated, 2);
  assert.ok(r.text.includes("x".repeat(100)));
  assert.ok(r.text.length <= 2100 + 40); // + "[…truncated]" markers
  const aLen = (r.text.match(/a+/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
  const bLen = (r.text.match(/b{10,}/g) ?? []).reduce((m, s) => Math.max(m, s.length), 0);
  assert.ok(Math.abs(aLen - bLen) <= 1);
  assert.ok(aLen > 900);
});

test("examNoteMarkdown links the class and sources", () => {
  const md = examNoteMarkdown("CIS 3730", "## Key concepts\n- x", [{ title: "Lecture 1", path: "p", text: "" }], "2026-12-09", 1);
  assert.match(md, /^---\ntype: exam-prep\nclass: "\[\[CIS 3730\]\]"/);
  assert.match(md, /tags: \[exam-prep, flashcards\/cis-3730\]/);
  assert.match(md, /Built from 1 note: \[\[Lecture 1\]\]\n> 1 long note was shortened/);
});
