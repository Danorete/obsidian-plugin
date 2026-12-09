import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGitHubUrl, renderTemplate, safeFileName, yamlValue } from "../src/lib/github";

test("parses repo, PR, issue and short forms", () => {
  assert.deepEqual(parseGitHubUrl("https://github.com/pandas-dev/pandas"), { kind: "repo", owner: "pandas-dev", repo: "pandas" });
  assert.deepEqual(parseGitHubUrl("github.com/a/b/pull/42/files?x=1"), { kind: "pull", owner: "a", repo: "b", number: 42 });
  assert.deepEqual(parseGitHubUrl("https://github.com/a/b/issues/7#issuecomment-1"), { kind: "issue", owner: "a", repo: "b", number: 7 });
  assert.deepEqual(parseGitHubUrl("a/b.js"), { kind: "repo", owner: "a", repo: "b.js" });
  assert.deepEqual(parseGitHubUrl("https://github.com/a/b.git"), { kind: "repo", owner: "a", repo: "b" });
  assert.throws(() => parseGitHubUrl("https://gitlab.com/a/b"), /doesn't look like/);
});

test("renderTemplate fills and blanks placeholders", () => {
  assert.equal(renderTemplate("# {{title}} {{ missing }}!", { title: "Hi" }), "# Hi !");
});

test("safeFileName strips illegal characters", () => {
  assert.equal(safeFileName('Fix: a/b "bug" #12'), "Fix- a-b -bug- -12");
});

test("yamlValue quotes when needed", () => {
  assert.equal(yamlValue("open"), "open");
  assert.equal(yamlValue("https://github.com/a/b"), "https://github.com/a/b");
  assert.equal(yamlValue("a: b"), '"a: b"');
});

import { formatGitHubSection, languageSummary, repoKey } from "../src/lib/github";

test("languageSummary", () => {
  assert.equal(languageSummary({ TypeScript: 900, CSS: 95, HTML: 5 }), "TypeScript 90%, CSS 10%, HTML 1%");
  assert.equal(languageSummary({}), "");
});

test("repoKey normalizes", () => {
  assert.equal(repoKey("https://github.com/Danorete/Genethra.git"), "danorete/genethra");
  assert.equal(repoKey(""), null);
  assert.equal(repoKey("not a url at all"), null);
});

test("formatGitHubSection", () => {
  const s = formatGitHubSection({
    fullName: "a/b", url: "https://github.com/a/b", pushedAt: "2026-12-09", stars: 1, forks: 0, openIssues: 2,
    archived: false, languages: { Python: 1 }, today: "2026-12-09",
    commits: [{ date: "2026-12-08", message: "Fix | bug\n\nbody", sha: "abcdef123", url: "u" }],
    pulls: [{ number: 3, title: "Add x", url: "p" }],
  });
  assert.match(s, /Languages:\*\* Python 100%/);
  assert.match(s, /Open PRs \(1\):\*\* \[#3 Add x\]\(p\)/);
  assert.match(s, /- 2026-12-08 — Fix \\\| bug \(\[abcdef1\]\(u\)\)/);
});
