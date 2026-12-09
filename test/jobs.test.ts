import { test } from "node:test";
import assert from "node:assert/strict";
import { computeJobStats, filterByDays, locationType, responseDays, roleCategory, toApplication } from "../src/lib/jobs";

const app = (name: string, fm: Record<string, unknown>) => toApplication(`04 Job Search/Applications/${name}.md`, fm);
const apps = [
  app("A", { company: "A", role: "Data Analyst", status: "ghosted", source: "Handshake", applied: "2026-08-24", location: "Onsite, Atlanta" }),
  app("B", { company: "B", role: "Digital Marketing Analyst", status: "rejected", source: "Handshake", applied: "2026-09-01", last_contact: "2026-09-15" }),
  app("C", { company: "C", role: "Business Analyst", status: "interviewing", source: "LinkedIn", applied: "2026-10-01", location: "Remote" }),
  app("D", { company: "D", role: "Intern", status: "offer", source: "LinkedIn", applied: "2026-10-05", location: "Hybrid - Atlanta" }),
  app("E", { company: "E", role: "SWE", status: "wishlist" }),
];

test("toApplication normalizes fields", () => {
  const a = app("X", { status: "Ghosted", applied: "2026-08-24", follow_up: false, fit: "", competencies: ["a", "b"] });
  assert.equal(a.status, "ghosted");
  assert.equal(a.fit, null);
  assert.deepEqual(a.competencies, ["a", "b"]);
  assert.equal(app("Y", {}).status, "unknown");
});

test("buckets", () => {
  assert.equal(roleCategory("Data Science Intern - May 2027 Grads"), "Data & analytics");
  assert.equal(roleCategory("Digital Marketing Analyst"), "Marketing & comms");
  assert.equal(locationType("Onsite, Atlanta (Buckhead)"), "On-site");
  assert.equal(roleCategory("Claims Analyst"), "Insurance & risk");
  assert.equal(roleCategory("Associate Analyst"), "Analyst (general)");
  assert.equal(roleCategory("Role not named in confirmation"), "Role not named");
  assert.equal(roleCategory("Summer Internship"), "Internships & programs");
  assert.equal(roleCategory("Artificial Intelligence Intern"), "Internships & programs");
  assert.equal(roleCategory(""), "Role not named");
  assert.equal(locationType(""), "Not specified");
});

test("funnel and rates", () => {
  const s = computeJobStats(apps);
  assert.equal(s.total, 5);
  assert.equal(s.submitted, 4);
  assert.equal(s.heardBack, 3);
  assert.equal(s.interviews, 2);
  assert.equal(s.offers, 1);
  assert.equal(s.responseRate, 0.75);
  const hs = s.bySource.find((g) => g.key === "Handshake")!;
  assert.deepEqual([hs.submitted, hs.heardBack, hs.responseRate], [2, 1, 0.5]);
  assert.deepEqual(s.byMonth, [{ month: "2026-08", count: 1 }, { month: "2026-09", count: 1 }, { month: "2026-10", count: 2 }]);
});

test("response days from timeline, falling back to last_contact", () => {
  const c = apps[2];
  assert.equal(responseDays(c, "- 2026-10-01: applied\n- 2026-10-11: status applied → interviewing"), 10);
  assert.equal(responseDays(apps[1], ""), 14); // last_contact fallback
  assert.equal(responseDays(apps[0], "- 2026-12-05: marked ghosted"), null);
  const sameDay = toApplication("x.md", { status: "rejected", applied: "2026-08-18" });
  assert.equal(responseDays(sameDay, "- 2026-08-18: rejected"), null); // import artifact
  const s = computeJobStats(apps, { [c.path]: "- 2026-10-11: interview invite" });
  assert.equal(s.responseSamples, 2);
  assert.equal(s.medianResponseDays, 12);
});

test("filterByDays", () => {
  assert.equal(filterByDays(apps, 30, "2026-10-20").length, 2);
  assert.equal(filterByDays(apps, null, "2026-10-20").length, 5);
});
