import { test } from "node:test";
import assert from "node:assert/strict";
import { destination, folderCandidates, normalizeSuggestion, typeSchemas } from "../src/lib/inbox";

test("folderCandidates drops inbox, tooling folders and deep paths", () => {
  const f = ["00 Inbox", "00 Inbox/x", "02 Classes", "02 Classes/MATH 1113", "02 Classes/MATH 1113/Week 1", "Templates", "Attachments/Excalidraw", "Scripts", "04 Job Search"];
  assert.deepEqual(folderCandidates(f, "00 Inbox"), ["02 Classes", "02 Classes/MATH 1113", "04 Job Search"]);
});

test("typeSchemas finds common keys per type", () => {
  const s = typeSchemas([
    { type: "application", company: "A", role: "x", status: "applied" },
    { type: "Application", company: "B", role: "y", status: "applied", rare: 1 },
    { type: "application", company: "C", role: "z", status: "rejected" },
    { type: "application", company: "D", status: "applied" },
    { type: "application", company: "E", status: "applied" },
    { type: "skill", tags: ["a"] },
    { title: "untyped" },
  ]);
  assert.deepEqual(s.application, ["company", "status", "role"]);
  assert.deepEqual(s.skill, ["tags"]);
  assert.deepEqual(Object.keys(s), ["application", "skill"]);
});

test("normalizeSuggestion keeps real folders and simple properties only", () => {
  const folders = ["04 Job Search/Applications", "05 Resources"];
  const s = normalizeSuggestion(
    { folder: "04 job search/applications/", type: "Application", properties: { company: " Acme ", fit: 4, tags: ["job", ""], "bad key": 1, nested: { a: 1 }, type: "x" }, reason: "A posting" },
    "00 Inbox/a.md",
    folders,
    ["application"]
  );
  assert.deepEqual(s, { path: "00 Inbox/a.md", folder: "04 Job Search/Applications", type: "application", properties: { company: "Acme", fit: 4, tags: ["job"] }, reason: "A posting" });
  assert.equal(normalizeSuggestion({ folder: "Nowhere" }, "p", folders, []).folder, null);
});

test("destination avoids collisions", () => {
  const taken = new Set(["F/a.md", "F/a 2.md"]);
  assert.equal(destination("F", "a", (p) => taken.has(p)), "F/a 3.md");
  assert.equal(destination("F", "b", (p) => taken.has(p)), "F/b.md");
});
