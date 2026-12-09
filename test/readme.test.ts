import { test } from "node:test";
import assert from "node:assert/strict";
import { projectContext, readmeNote } from "../src/lib/readme";

const note = `---
type: project
area: analytics
repo: me/sales
---
## Goal
Find churn drivers.

## Details
Python + SQL.

## Log
${Array.from({ length: 30 }, (_, i) => `- 2026-01-${String(i + 1).padStart(2, "0")}: step ${i + 1}`).join("\n")}

## Findings
Churn is 12% higher on monthly plans.
`;

test("projectContext orders sections, keeps recent log lines and extra sections", () => {
  const ctx = projectContext("Churn", { type: "project", area: "analytics", repo: "me/sales" }, note);
  assert.match(ctx, /^Project: Churn\narea: analytics\nrepo: me\/sales/);
  assert.ok(ctx.indexOf("## Goal") < ctx.indexOf("## Details"));
  assert.ok(ctx.includes("step 30") && !ctx.includes("step 5\n"));
  assert.match(ctx, /## Other notes\n## Findings\nChurn is 12% higher/);
  assert.ok(!/## Other notes[\s\S]*## Goal/.test(ctx));
});

test("projectContext respects the budget", () => {
  assert.ok(projectContext("X", {}, "x".repeat(50000), 1000).length < 1100);
});

test("readmeNote links the project", () => {
  assert.equal(readmeNote("Churn", "# Churn\n", "2026-12-09"), '---\ntype: readme\nproject: "[[Churn]]"\ncreated: 2026-12-09\n---\n# Churn\n');
});
