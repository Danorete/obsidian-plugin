import { test } from "node:test";
import assert from "node:assert/strict";
import { computeFollowUps } from "../src/lib/followups";
import { toApplication } from "../src/lib/jobs";

const a = (name: string, fm: Record<string, unknown>) => toApplication(`${name}.md`, fm);
const opts = { staleDays: 14, remindUnanswered: true };

test("due next steps, flagged and unanswered applications; closed ones skipped", () => {
  const apps = [
    a("Due", { status: "interviewing", next_step: "Send thank-you", next_step_date: "2026-12-07" }),
    a("Future", { status: "applied", applied: "2026-10-01", next_step_date: "2026-12-20" }),
    a("Flagged", { status: "applied", follow_up: true, applied: "2026-11-01", last_contact: "2026-11-10" }),
    a("Quiet", { status: "applied", applied: "2026-11-01" }),
    a("Recent", { status: "applied", applied: "2026-12-01" }),
    a("Ghosted", { status: "ghosted", applied: "2026-01-01", next_step_date: "2026-02-01" }),
  ];
  const r = computeFollowUps(apps, "2026-12-09", opts);
  assert.deepEqual(r.map((f) => [f.app.name, f.daysOverdue]), [["Quiet", 24], ["Flagged", 15], ["Due", 2]]);
  assert.match(r[2].reason, /Send thank-you/);
  assert.equal(computeFollowUps(apps, "2026-12-09", { ...opts, remindUnanswered: false }).length, 2);
});
