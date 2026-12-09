import { test } from "node:test";
import assert from "node:assert/strict";
import { extractOpenTasks, insertTasksUnderHeading, markForwarded } from "../src/lib/tasks";

const yesterday = "# Mon\n- [ ] Email prof\n  - [ ] attach draft\n- [x] Done thing\n```\n- [ ] in code\n```\n";

test("extracts open tasks with indentation, skips code blocks", () => {
  assert.deepEqual(extractOpenTasks(yesterday), ["- [ ] Email prof", "  - [ ] attach draft"]);
});

test("creates heading when missing", () => {
  const r = insertTasksUnderHeading("# Tue\n", "## Carry-Forward", ["- [ ] A"]);
  assert.equal(r.content, "# Tue\n\n## Carry-Forward\n- [ ] A\n");
});

test("inserts at end of existing section and de-duplicates", () => {
  const today = "## Carry-Forward\n- [x] A\n\n## Notes\nhi";
  const r = insertTasksUnderHeading(today, "## Carry-Forward", ["- [ ] A", "- [ ] B"]);
  assert.deepEqual(r.added, ["- [ ] B"]);
  assert.equal(r.content, "## Carry-Forward\n- [x] A\n- [ ] B\n\n## Notes\nhi");
});

test("markForwarded changes only carried tasks", () => {
  assert.equal(markForwarded("- [ ] A\n- [ ] B", ["- [ ] A"]), "- [>] A\n- [ ] B");
});
