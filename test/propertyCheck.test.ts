import { test } from "node:test";
import assert from "node:assert/strict";
import { checkNote, DEFAULT_SCHEMA, fixDate, parseSchema, suggestEnum } from "../src/lib/propertyCheck";

test("suggestEnum: case, prefix, typo, ambiguity", () => {
  const s = ["active", "paused", "completed"];
  assert.equal(suggestEnum("Active", s), "active");
  assert.equal(suggestEnum("complete", s), "completed");
  assert.equal(suggestEnum("pasued", s), "paused");
  assert.equal(suggestEnum("archived", s), undefined);
  assert.equal(suggestEnum("interview", DEFAULT_SCHEMA.application.enums!.status), "interviewing");
  assert.equal(suggestEnum("to read", DEFAULT_SCHEMA.resource.enums!.status), "to-read");
});

test("fixDate normalizes common formats only", () => {
  assert.equal(fixDate("12/5/2026"), "2026-12-05");
  assert.equal(fixDate("2026/1/9"), "2026-01-09");
  assert.equal(fixDate("next week"), undefined);
});

test("checkNote finds missing, enum, date, number and type-case problems", () => {
  const issues = checkNote("a.md", { type: "Application", company: "Acme", status: "Interview", applied: "", fit: "4", next_step_date: "12/20/2026" }, DEFAULT_SCHEMA);
  const byKey = Object.fromEntries(issues.map((i) => [i.key, i]));
  assert.equal(byKey.role.problem, "missing");
  assert.equal(byKey.status.fix, "interviewing");
  assert.equal(byKey.applied, undefined); // only required once submitted ("Interview" isn't a valid status yet)
  assert.equal(byKey.fit.fix, 4);
  assert.equal(byKey.next_step_date.fix, "2026-12-20");
  assert.equal(byKey.type.fix, "application");
});

test("checkNote: conditional requirement, ranges, unknown types", () => {
  const i = checkNote("b.md", { type: "application", company: "A", role: "R", status: "ghosted" }, DEFAULT_SCHEMA);
  assert.deepEqual(i.map((x) => [x.key, x.detail]), [["applied", "needed when status is ghosted"]]);
  assert.equal(checkNote("s.md", { type: "story", primary_competency: "x", strength: 7 }, DEFAULT_SCHEMA)[0].problem, "out of range");
  assert.deepEqual(checkNote("r.md", { type: "resource", status: "active" }, DEFAULT_SCHEMA).map((x) => [x.problem, x.fix]), [["not allowed", undefined]]);
  assert.deepEqual(checkNote("x.md", { type: "daily" }, DEFAULT_SCHEMA), []);
});

test("parseSchema validates shape", () => {
  assert.ok(parseSchema(JSON.stringify(DEFAULT_SCHEMA)).application);
  assert.throws(() => parseSchema("[]"), /JSON object/);
  assert.throws(() => parseSchema('{"a":{"enums":{"s":"x"}}}'), /must be a list/);
});
