import { test } from "node:test";
import assert from "node:assert/strict";
import { addToBank, BANK_HEADER, normalizeBullets, parseBank } from "../src/lib/bullets";

test("normalizeBullets strips markers, dedupes and caps", () => {
  assert.deepEqual(normalizeBullets(["- Built X", "1. Built X.", '"Led Y"', "", "Cut Z", "Extra"]), ["Built X", "Led Y", "Cut Z"]);
  assert.deepEqual(normalizeBullets("nope"), []);
});

test("addToBank creates the section, appends to it, and skips duplicates", () => {
  let r = addToBank(BANK_HEADER, "Sales Dashboard", ["Built a Power BI dashboard", "Cut reporting time [X%]"], "2026-12-09");
  assert.equal(r.added, 2);
  r = addToBank(r.content + "\n## [[Other]]\n- keep me\n", "Sales Dashboard", ["Built a Power BI dashboard", "Automated refresh with Python"], "2026-12-10");
  assert.equal(r.added, 1);
  const bank = parseBank(r.content);
  assert.deepEqual(bank.map((b) => [b.project, b.text]), [
    ["Sales Dashboard", "Built a Power BI dashboard"],
    ["Sales Dashboard", "Cut reporting time [X%]"],
    ["Sales Dashboard", "Automated refresh with Python"],
    ["Other", "keep me"],
  ]);
  assert.equal(addToBank(r.content, "Sales Dashboard", ["built a power bi dashboard"], "x").added, 0);
});

test("parseBank ignores tasks and lines before the first heading", () => {
  assert.deepEqual(parseBank("- intro\n## [[P|alias]]\n- [ ] todo\n- real"), [{ project: "P", text: "real" }]);
});
