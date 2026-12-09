import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAction, parseValue } from "../src/lib/frontmatter";

test("parseValue types", () => {
  assert.equal(parseValue("true"), true);
  assert.equal(parseValue("3"), 3);
  assert.deepEqual(parseValue("[a, b]"), ["a", "b"]);
  assert.deepEqual(parseValue("a, b", true), ["a", "b"]);
  assert.equal(parseValue("hello"), "hello");
});

test("set merges into existing arrays without losing items", () => {
  const fm = { tags: ["x", "y"] };
  assert.equal(applyAction(fm, { kind: "set", key: "tags", value: ["y", "z"], overwrite: false }), true);
  assert.deepEqual(fm.tags, ["x", "y", "z"]);
  assert.equal(applyAction(fm, { kind: "set", key: "tags", value: ["x"], overwrite: false }), false);
});

test("set respects overwrite for scalars", () => {
  const fm: Record<string, unknown> = { status: "active" };
  assert.equal(applyAction(fm, { kind: "set", key: "status", value: "done", overwrite: false }), false);
  assert.equal(applyAction(fm, { kind: "set", key: "status", value: "done", overwrite: true }), true);
  assert.equal(fm.status, "done");
});

test("rename and delete", () => {
  const fm: Record<string, unknown> = { old: 1, taken: 2 };
  assert.equal(applyAction(fm, { kind: "rename", key: "old", newKey: "taken", overwrite: false }), false);
  assert.equal(applyAction(fm, { kind: "rename", key: "old", newKey: "new", overwrite: false }), true);
  assert.deepEqual(fm, { taken: 2, new: 1 });
  assert.equal(applyAction(fm, { kind: "delete", key: "taken" }), true);
  assert.equal(applyAction(fm, { kind: "delete", key: "missing" }), false);
});
