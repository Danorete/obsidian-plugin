import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, describeNote, renderIndexBlock, upsertIndexBlock, INDEX_START, INDEX_END } from "../src/lib/folderIndex";

test("describeNote prefers frontmatter, then the AI summary, then the first prose line", () => {
  assert.equal(describeNote("# T\nbody", { description: "From frontmatter" }), "From frontmatter");
  assert.equal(describeNote("---\na: 1\n---\n> [!summary] AI summary\n> The summary line.\n>\n> - point\n\nbody"), "The summary line.");
  assert.equal(describeNote("---\na: 1\n---\n# Title\n\n```sql\nSELECT 1\n```\n- [ ] task\nSee [[Other|the other]] and [[Third]] **now**.\n"), "See the other and Third now.");
  assert.equal(describeNote("# Only a heading\n"), "");
});

test("describeNote cuts long text at a word boundary", () => {
  const d = describeNote("word ".repeat(60));
  assert.ok(d.length <= 141, String(d.length));
  assert.ok(d.endsWith("…"));
  assert.ok(!d.includes("wor…"));
});

test("buildIndex lists direct notes, links a subfolder hub instead of its notes, groups hub-less subfolders", () => {
  const n = (path: string, description = "") => ({ path, link: path.replace(/\.md$/, "").split("/").pop()!, description });
  const groups = buildIndex("Biz", [
    n("Biz/Biz.md", "the hub itself"),
    n("Biz/Pricing.md", "How we price"),
    n("Biz/Audience.md"),
    n("Biz/Crew/Crew.md", "Main product"),
    n("Biz/Crew/Features.md"),
    n("Biz/Ads/Hooks.md", "Ad hooks"),
    n("Biz/Ads/old/Draft.md"),
    n("Elsewhere/Note.md"),
    n("Bizarre/Not mine.md"),
  ]);
  assert.deepEqual(groups, [
    { label: "", items: [{ link: "Audience", description: "" }, { link: "Crew", description: "Main product" }, { link: "Pricing", description: "How we price" }] },
    { label: "Ads", items: [{ link: "Hooks", description: "Ad hooks" }] },
    { label: "Ads/old", items: [{ link: "Draft", description: "" }] },
  ]);
});

test("renderIndexBlock writes one line per note inside the markers", () => {
  const block = renderIndexBlock([
    { label: "", items: [{ link: "A", description: "first" }, { link: "B", description: "" }] },
    { label: "Sub", items: [{ link: "C", description: "third" }] },
  ]);
  assert.equal(block, `${INDEX_START}\n- [[A]] — first\n- [[B]]\n\n**Sub**\n- [[C]] — third\n${INDEX_END}`);
  assert.equal(renderIndexBlock([]), `${INDEX_START}\n_No notes yet._\n${INDEX_END}`);
});

test("upsertIndexBlock replaces only the old block and appends when there is none", () => {
  const oldBlock = `${INDEX_START}\n- [[Old]]\n${INDEX_END}`;
  const newBlock = `${INDEX_START}\n- [[New]]\n${INDEX_END}`;
  assert.equal(upsertIndexBlock(`# Hub\nmy intro\n\n${oldBlock}\n\nmy outro\n`, newBlock), `# Hub\nmy intro\n\n${newBlock}\n\nmy outro\n`);
  assert.equal(upsertIndexBlock("# Hub\nmy intro\n", newBlock), `# Hub\nmy intro\n\n${newBlock}\n`);
  assert.equal(upsertIndexBlock("", newBlock), `${newBlock}\n`);
});
