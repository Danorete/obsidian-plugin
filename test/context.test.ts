import { test } from "node:test";
import assert from "node:assert/strict";
import { packContext, TRUNCATED } from "../src/lib/context";

test("short notes are kept whole and their unused share goes to longer notes", () => {
  const parts = packContext([{ title: "A", text: "x".repeat(10) }, { title: "B", text: "y".repeat(500) }], 200);
  assert.equal(parts[0].text, "x".repeat(10));
  assert.equal(parts[1].text, "y".repeat(190) + TRUNCATED);
});

test("everything fits: nothing is truncated", () => {
  const input = [{ title: "A", text: "aaa" }, { title: "B", text: "bbbb" }];
  assert.deepEqual(packContext(input, 100), input);
});

test("no note takes more than the budget in total and none is dropped", () => {
  const parts = packContext([1, 2, 3].map((i) => ({ title: `N${i}`, text: "z".repeat(1000) })), 300);
  assert.equal(parts.length, 3);
  assert.deepEqual(parts.map((p) => p.text.replace(TRUNCATED, "").length), [100, 100, 100]);
});

import { pickDeepDives, questionTerms } from "../src/lib/context";

test("questionTerms drops short and filler words", () => {
  assert.deepEqual(questionTerms("How did we fix the CSV parser?"), ["fix", "csv", "parser"]);
});

test("pickDeepDives returns the days whose index matches, best first, newest first on a tie", () => {
  const days = [
    { name: "2026-12-09", lines: ["- 09:00 — [[#Email campaign]]"] },
    { name: "2026-12-08", lines: ["- 10:00 — [[#CSV parser fix]]", "- 15:00 — [[#Parser tests]]"] },
    { name: "2026-12-07", lines: ["- 11:00 — [[#CSV import]]"] },
    { name: "2026-12-06", lines: ["- 11:00 — [[#CSV export]]"] },
  ];
  assert.deepEqual(pickDeepDives(days, ["csv", "parser"], 2), ["2026-12-08", "2026-12-07"]);
  assert.deepEqual(pickDeepDives(days, ["budget"], 2), []);
});
