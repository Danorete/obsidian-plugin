import { test } from "node:test";
import assert from "node:assert/strict";
import { findDuplicateGroups, findDuplicatesOf, normCompany } from "../src/lib/duplicates";

const a = (path: string, company: string, role: string) => ({ path, company, role });

test("normCompany strips suffixes and punctuation", () => {
  assert.equal(normCompany("The Home Depot, Inc."), "home depot");
  assert.equal(normCompany("AT&T Corp"), "at and t");
});

test("same and similar roles match; different roles and unnamed don't", () => {
  const others = [
    a("1.md", "ADP Inc", "Data Science Intern - May 2027 Grads"),
    a("2.md", "ADP", "Data Science Internship"),
    a("3.md", "ADP", "Sales Associate"),
    a("4.md", "ADP", "Role not named in confirmation"),
  ];
  const r = findDuplicatesOf(a("new.md", "ADP", "Data Science Intern - May 2027 Grads"), others);
  assert.deepEqual(r, [{ path: "1.md", kind: "same role" }, { path: "2.md", kind: "similar role" }]);
  assert.deepEqual(findDuplicatesOf(a("n.md", "ADP", "Role not named in confirmation"), others), []);
});

test("groups", () => {
  const g = findDuplicateGroups([a("1", "X", "Data Analyst"), a("2", "X Inc", "Data Analyst Intern"), a("3", "Y", "Data Analyst")]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].map((x) => x.path), ["1", "2"]);
});

test("different application cycles are not duplicates", () => {
  const others = [a("1", "Shaw Industries Group", "Fall 2026 Information Technology Internship-Co-op")];
  assert.deepEqual(findDuplicatesOf(a("2", "Shaw Industries Group, Inc.", "Spring 2027 Information Technology Internship or Co-op"), others), []);
  assert.equal(findDuplicatesOf(a("3", "HD Supply", "IT Intern - Summer 2027"), [a("4", "HD Supply", "IT Intern")]).length, 1);
});
