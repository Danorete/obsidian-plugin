import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelTask, completeTask, findStaleTasks, replaceTaskLine, rescheduleTask, taskLabel } from "../src/lib/staleTasks";

const today = "2026-12-09";
const src = (path: string, modified: string, content: string) => ({ path, modified, content });

test("findStaleTasks: overdue first, then untouched; skips empty, templates, code, future", () => {
  const tasks = findStaleTasks(
    [
      src("a.md", "2026-12-08", "- [ ] Pay rent 📅 2026-12-01\n- [ ] Future 📅 2026-12-20\n- [ ] \n- [ ] Follow up 📅 <% tp.date.now() %>\n- [x] done 📅 2026-01-01"),
      src("b.md", "2026-11-01", "- [ ] Old idea\n```\n- [ ] in code\n```\n  - [ ] nested old"),
      src("c.md", "2026-12-05", "- [ ] Recent idea\n- [ ] Logged ➕ 2026-10-01"),
    ],
    today,
    14
  );
  assert.deepEqual(tasks.map((t) => [t.path, t.text, t.reason]), [
    ["a.md", "Pay rent", "overdue 8 days (due 2026-12-01)"],
    ["c.md", "Logged", "untouched 69 days"],
    ["b.md", "Old idea", "untouched 38 days"],
    ["b.md", "nested old", "untouched 38 days"],
  ]);
});

test("task actions use Tasks plugin format", () => {
  assert.equal(completeTask("- [ ] Pay rent 📅 2026-12-01", today), "- [x] Pay rent 📅 2026-12-01 ✅ 2026-12-09");
  assert.equal(cancelTask("  - [ ] Idea", today), "  - [-] Idea ❌ 2026-12-09");
  assert.equal(rescheduleTask("- [ ] Pay 📅 2026-12-01 #home", "2026-12-16"), "- [ ] Pay 📅 2026-12-16 #home");
  assert.equal(rescheduleTask("- [ ] Pay", "2026-12-16"), "- [ ] Pay 📅 2026-12-16");
  assert.equal(taskLabel("Pay rent 📅 2026-12-01 ⏫"), "Pay rent");
});

test("replaceTaskLine follows moved lines and refuses ambiguity", () => {
  const c = "x\n- [ ] A\n- [ ] B";
  assert.equal(replaceTaskLine(c, 1, "- [ ] A", "- [x] A"), "x\n- [x] A\n- [ ] B");
  assert.equal(replaceTaskLine("new\n" + c, 1, "- [ ] A", "- [x] A"), "new\nx\n- [x] A\n- [ ] B");
  assert.equal(replaceTaskLine("- [ ] A\n- [ ] A", 5, "- [ ] A", "z"), null);
});
