import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyLogged, describeChanges, tracked } from "../src/lib/timeline";

test("describeChanges", () => {
  assert.deepEqual(describeChanges(tracked({ status: "applied" }), tracked({ status: "Interviewing", stage: "phone screen" })), [
    "status applied → interviewing",
    "stage set to phone screen",
  ]);
  assert.deepEqual(describeChanges(tracked({ status: "applied" }), tracked({ status: "applied" })), []);
  assert.deepEqual(describeChanges(tracked({ status: "applied" }), tracked({ status: "" })), []);
});

test("alreadyLogged dedups lines written by other tools", () => {
  const note = "## Timeline\n- 2026-12-05: marked ghosted (no reply)\n\n## Notes\n- 2026-12-09 interviewing";
  assert.equal(alreadyLogged(note, "2026-12-05", "ghosted"), true);
  assert.equal(alreadyLogged(note, "2026-12-09", "interviewing"), false); // only the Timeline section counts
});
