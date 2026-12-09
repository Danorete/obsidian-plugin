import { test } from "node:test";
import assert from "node:assert/strict";
import { kindOf, mentions, skillMatrix, skillTerms } from "../src/lib/skills";

test("skillTerms splits compound names and adds aliases", () => {
  assert.deepEqual(skillTerms("Tableau & Data Visualization"), ["tableau & data visualization", "tableau", "data visualization"]);
  assert.deepEqual(skillTerms("ERP & Business Processes (SAP)", ["S/4HANA"]), ["erp & business processes (sap)", "erp", "business processes", "sap", "s/4hana"]);
  assert.ok(skillTerms("AI, LLMs & Automation").includes("llms"));
});

test("mentions uses word boundaries and optional plural", () => {
  assert.ok(mentions(["sql"], "Strong SQL and Excel"));
  assert.ok(!mentions(["sql"], "NoSQLish"));
  assert.ok(mentions(["llms"], "experience with LLM tools"));
  assert.ok(mentions(["ai"], "AI Intern"));
  assert.ok(!mentions(["ai"], "maintain records"));
  assert.ok(mentions(["c++"], "C++ developer"));
});

test("skillMatrix classifies and sorts by gap", () => {
  const skills = ["SQL", "Python", "Tableau"].map((n) => ({ path: `S/${n}.md`, name: n, terms: [n.toLowerCase()] }));
  const ev = new Map([
    ["S/SQL.md", [{ source: "P/a.md", kind: kindOf("project") }, { source: "C/db.md", kind: kindOf("class") }, { source: "P/a.md", kind: kindOf("project") }]],
    ["S/Python.md", [{ source: "C/cs.md", kind: kindOf("lecture") }]],
  ]);
  const rows = skillMatrix(skills, ev, new Map([["S/Tableau.md", 9], ["S/SQL.md", 20]]));
  assert.deepEqual(rows.map((r) => [r.skill.name, r.status, r.proof, r.demand]), [
    ["Tableau", "no proof", 0, 9],
    ["Python", "thin", 1, 0],
    ["SQL", "proven", 2, 20],
  ]);
});
