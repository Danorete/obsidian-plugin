// Pure logic for the skills evidence matrix: which skills have proof, and which jobs ask for them.

export interface SkillInfo {
  path: string;
  name: string;
  terms: string[]; // phrases that count as a mention in job text
}

/** Phrases for a skill: its name split on & , / ( ) plus aliases/keywords. "Power BI" → ["power bi"]. */
export function skillTerms(name: string, extra: unknown[] = []): string[] {
  const parts = name.split(/\s*(?:&|,|\/|\(|\)|\band\b)\s*/i);
  const all = [name, ...parts, ...extra.map(String)].map((t) => t.trim()).filter((t) => t.length >= 2);
  return [...new Set(all.map((t) => t.toLowerCase()))];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True if any term appears as a whole word/phrase. Plural "s" is optional ("LLM" matches "LLMs"). */
export function mentions(terms: string[], text: string): boolean {
  const t = text.toLowerCase();
  return terms.some((term) => {
    const base = term.replace(/s$/, "");
    return new RegExp(`(^|[^a-z0-9+#])${esc(base)}s?($|[^a-z0-9+#])`).test(t);
  });
}

export type EvidenceKind = "project" | "story" | "class" | "other";

export interface Evidence {
  source: string; // note path
  kind: EvidenceKind;
}

export interface SkillRow {
  skill: SkillInfo;
  evidence: Record<EvidenceKind, string[]>;
  proof: number; // projects + stories + classes
  demand: number; // applications asking for it
  status: "proven" | "thin" | "no proof";
}

export function kindOf(type: unknown): EvidenceKind {
  const t = String(type ?? "").toLowerCase();
  return t === "project" ? "project" : t === "story" ? "story" : t === "class" || t === "lecture" ? "class" : "other";
}

/**
 * proven = a project or story plus at least one more piece of proof; thin = some proof;
 * no proof = nothing. Sorted by biggest gap first (demand high, proof low).
 */
export function skillMatrix(skills: SkillInfo[], evidence: Map<string, Evidence[]>, demand: Map<string, number>): SkillRow[] {
  return skills
    .map((skill) => {
      const ev: Record<EvidenceKind, string[]> = { project: [], story: [], class: [], other: [] };
      for (const e of evidence.get(skill.path) ?? []) if (!ev[e.kind].includes(e.source)) ev[e.kind].push(e.source);
      const proof = ev.project.length + ev.story.length + ev.class.length;
      const status: SkillRow["status"] = proof === 0 ? "no proof" : (ev.project.length || ev.story.length) && proof >= 2 ? "proven" : "thin";
      return { skill, evidence: ev, proof, demand: demand.get(skill.path) ?? 0, status };
    })
    .sort((a, b) => {
      const order = { "no proof": 0, thin: 1, proven: 2 };
      return order[a.status] - order[b.status] || b.demand - a.demand || a.skill.name.localeCompare(b.skill.name);
    });
}
