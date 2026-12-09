import { test } from "node:test";
import assert from "node:assert/strict";
import { rankStories, suggestionsMarkdown, toStory } from "../src/lib/stories";

const s1 = toStory("Stories/BalanX internship.md", { primary_competency: "ambiguity-decisions", competencies: ["ambiguity-decisions", "multitasking"], strength: 3, needs_details: true },
  "> **One-liner:** Said yes on a trial basis.");
const s2 = toStory("Stories/Dashboard rebuild.md", { competencies: ["stakeholder-communication", "data-storytelling"], strength: 5 });
const s3 = toStory("Stories/Other.md", { competencies: ["leadership"], strength: 4 });

test("toStory parses fields", () => {
  assert.deepEqual([s1.name, s1.strength, s1.needsDetails, s1.oneLiner], ["BalanX internship", 3, true, "Said yes on a trial basis."]);
});

test("rankStories prefers listed competencies, then text matches, then strength", () => {
  const r = rankStories([s1, s2, s3], ["stakeholder-communication"], "You will juggle multitasking across projects");
  assert.deepEqual(r.map((x) => x.story.name), ["Dashboard rebuild", "BalanX internship", "Other"]);
  assert.deepEqual(r[1].matched, ["multitasking"]);
});

test("suggestionsMarkdown flags stories needing details", () => {
  const md = suggestionsMarkdown([{ story: s1, reason: "Shows judgment", opener: "When I got an unpaid offer…" }]);
  assert.match(md, /\[\[BalanX internship\]\] — strength 3\/5 · ⚠️ needs details/);
  assert.match(md, /\*Open with:\* "When I got/);
});
