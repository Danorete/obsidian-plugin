import { test } from "node:test";
import assert from "node:assert/strict";
import { addLogEntry, cleanTitle, readIndex, redactSecrets } from "../src/lib/sessionLog";

test("creates Index at the top (after frontmatter) and Detail at the end", () => {
  const note = "---\ntags: [daily]\n---\n# Tue\n\n- [ ] Email prof\n";
  const r = addLogEntry(note, { time: "14:05", title: "Fixed CSV parser", detail: "Quoted fields now work." });
  assert.equal(
    r.content,
    "---\ntags: [daily]\n---\n## Index\n- 14:05 — [[#Fixed CSV parser]]\n\n# Tue\n\n- [ ] Email prof\n\n" +
      "## Detail\n### Fixed CSV parser\nQuoted fields now work.\n"
  );
  assert.equal(r.heading, "Fixed CSV parser");
});

test("second entry appends to both sections and keeps the rest of the note", () => {
  const first = addLogEntry("", { time: "09:00", title: "Plan", detail: "a" }).content;
  const withNotes = first + "\n## Notes\nmine\n";
  const r = addLogEntry(withNotes, { time: "10:30", title: "Build", detail: "b\nc" });
  assert.equal(
    r.content,
    "## Index\n- 09:00 — [[#Plan]]\n- 10:30 — [[#Build]]\n\n## Detail\n### Plan\na\n### Build\nb\nc\n\n## Notes\nmine\n"
  );
});

test("a repeated title gets a numbered heading so the index link stays unique", () => {
  const first = addLogEntry("", { time: "09:00", title: "Plan", detail: "a" }).content;
  const r = addLogEntry(first, { time: "11:00", title: "Plan", detail: "b" });
  assert.equal(r.heading, "Plan (2)");
  assert.deepEqual(readIndex(r.content), ["- 09:00 — [[#Plan]]", "- 11:00 — [[#Plan (2)]]"]);
});

test("cleanTitle removes characters that break heading links", () => {
  assert.equal(cleanTitle("  Fix: [[parser]] #bug | v2^\nnext "), "Fix parser bug v2 next");
  assert.equal(cleanTitle("   "), "Untitled");
});

test("readIndex returns only the index lines and [] when there is no index", () => {
  assert.deepEqual(readIndex("# Day\ntext\n"), []);
  assert.deepEqual(readIndex("## Index\n- 09:00 — [[#A]]\n\ntext\n## Detail\n### A\n- not index\n"), ["- 09:00 — [[#A]]"]);
});

test("redactSecrets masks API keys and tokens, in the title and detail of an entry too", () => {
  const fakeKey = "sk-ant-" + "a".repeat(24);
  const fakePat = "github_pat_" + "B".repeat(30);
  assert.equal(redactSecrets(`key ${fakeKey} and ${fakePat}.`), "key [redacted] and [redacted].");
  assert.equal(redactSecrets("ghp_" + "c".repeat(36)), "[redacted]");
  assert.equal(redactSecrets("risk-analysis notes, task-and-more"), "risk-analysis notes, task-and-more");
  const r = addLogEntry("", { time: "09:00", title: "Key", detail: `used ${fakeKey}` });
  assert.ok(!r.content.includes(fakeKey));
});

test("headings inside the detail become bold lines so they cannot end the Detail section", () => {
  const r = addLogEntry("", { time: "09:00", title: "T", detail: "# Big\ntext\n```py\n# comment\n```" });
  assert.ok(r.content.endsWith("### T\n**Big**\ntext\n```py\n# comment\n```\n"), r.content);
});

test("saved keys passed as secrets are masked even when they match no known pattern", () => {
  const r = addLogEntry("", { time: "09:00", title: "T", detail: "token my-own-token-123" }, { secrets: ["my-own-token-123", ""] });
  assert.ok(r.content.includes("token [redacted]"));
});
