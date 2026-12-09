import { debounce, ItemView, WorkspaceLeaf } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { bars, openView, section, tile } from "./ui";
import { Evidence, kindOf, mentions, SkillInfo, skillMatrix, SkillRow, skillTerms } from "../lib/skills";
import { sectionText } from "../lib/sections";
import { notesOfType } from "../vaultData";

export const SKILLS_VIEW = "co-skills-view";

/** #14 — For each skill note: what proves it (projects, stories, classes) vs. how many jobs ask for it. */
export function registerSkillsMatrix(plugin: ClaudeObsidianPlugin) {
  plugin.registerView(SKILLS_VIEW, (leaf) => new SkillsView(leaf, plugin));
  plugin.addCommand({ id: "open-skills-matrix", name: "Open skills evidence matrix", callback: () => openView(plugin, SKILLS_VIEW) });
}

async function buildRows(plugin: ClaudeObsidianPlugin): Promise<{ rows: SkillRow[]; apps: number }> {
  const { app } = plugin;
  const skills: SkillInfo[] = notesOfType(app, "skill")
    .filter((n) => n.file.basename !== n.file.parent?.name) // hub note named after its folder
    .map((n) => {
      const extra = [n.fm.aliases, n.fm.keywords].flat().filter(Boolean);
      return { path: n.file.path, name: n.file.basename, terms: skillTerms(n.file.basename, extra) };
    });
  const skillPaths = new Set(skills.map((s) => s.path));

  // Proof: notes that link to a skill note (frontmatter links included). Applications count as demand.
  const evidence = new Map<string, Evidence[]>();
  const linkedDemand = new Map<string, Set<string>>();
  for (const [source, targets] of Object.entries(app.metadataCache.resolvedLinks)) {
    const fm = app.metadataCache.getCache(source)?.frontmatter;
    const type = String(fm?.type ?? "").toLowerCase();
    for (const target of Object.keys(targets)) {
      if (!skillPaths.has(target) || skillPaths.has(source)) continue;
      if (type === "application") {
        if (!linkedDemand.has(target)) linkedDemand.set(target, new Set());
        linkedDemand.get(target)!.add(source);
      } else if (!/templates\//i.test(source)) {
        if (!evidence.has(target)) evidence.set(target, []);
        evidence.get(target)!.push({ source, kind: kindOf(type) });
      }
    }
  }

  // Demand: applications that link to the skill, list it in required_skills, or mention it in the role/description.
  const apps = notesOfType(app, "application");
  const demand = new Map<string, number>();
  for (const { file, fm } of apps) {
    const content = await app.vault.cachedRead(file);
    const text = [fm.role, [fm.required_skills].flat().join(", "), sectionText(content, "## Job description")].filter(Boolean).join("\n");
    for (const s of skills) {
      if (linkedDemand.get(s.path)?.has(file.path) || mentions(s.terms, text)) demand.set(s.path, (demand.get(s.path) ?? 0) + 1);
    }
  }
  return { rows: skillMatrix(skills, evidence, demand), apps: apps.length };
}

class SkillsView extends ItemView {
  private root!: HTMLElement;
  private scheduleRender = debounce(() => this.render(), 1000, true);

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeObsidianPlugin) {
    super(leaf);
  }
  getViewType() { return SKILLS_VIEW; }
  getDisplayText() { return "Skills evidence"; }
  getIcon() { return "badge-check"; }

  async onOpen() {
    this.root = this.containerEl.children[1] as HTMLElement;
    this.root.addClass("co-analytics");
    this.registerEvent(this.app.metadataCache.on("resolved", () => this.scheduleRender()));
    await this.render();
  }

  private async render() {
    const { rows, apps } = await buildRows(this.plugin);
    const root = this.root;
    root.empty();
    root.createEl("h2", { text: "Skills evidence" });
    if (!rows.length) {
      root.createDiv({ cls: "co-callout", text: "No skill notes found. Add notes with `type: skill` (one per skill) and link them from projects, stories and classes." });
      return;
    }
    const tiles = root.createDiv("co-an-tiles");
    const count = (s: SkillRow["status"]) => rows.filter((r) => r.status === s).length;
    tile(tiles, String(count("proven")), "proven skills");
    tile(tiles, String(count("thin")), "thin evidence");
    tile(tiles, String(count("no proof")), "no proof yet");

    const asked = [...rows].sort((a, b) => b.demand - a.demand);
    const max = Math.max(...asked.map((r) => r.demand), 0);
    if (max) bars(root, asked.map((r) => [r.skill.name, r.demand]), apps, `How many of your ${apps} applications ask for each skill`, (n, share) => `${n} · ${Math.round(share * 100)}%`);
    else root.createDiv({ cls: "co-muted", text: "None of your applications mention these skills yet (role, required_skills or ## Job description)." });

    section(root, "Proof", "Notes that link to each skill note. Proven = a project or story plus one more piece of proof.");
    const table = root.createEl("table", { cls: "co-an-table co-skills-table" });
    const head = table.createEl("thead").createEl("tr");
    ["Skill", "Jobs asking", "Projects", "Stories", "Classes", "Other", "Status"].forEach((h) => head.createEl("th", { text: h }));
    const body = table.createEl("tbody");
    for (const r of rows) {
      const tr = body.createEl("tr");
      const a = tr.createEl("td").createEl("a", { text: r.skill.name, cls: "internal-link" });
      a.onclick = () => this.app.workspace.openLinkText(r.skill.path, "", false);
      tr.createEl("td", { text: String(r.demand) });
      for (const k of ["project", "story", "class", "other"] as const) {
        const td = tr.createEl("td", { text: String(r.evidence[k].length) });
        if (r.evidence[k].length) td.setAttr("title", r.evidence[k].map((p) => p.split("/").pop()!.replace(/\.md$/, "")).join("\n"));
      }
      tr.createEl("td", { text: r.status, cls: `co-skill-${r.status.replace(" ", "-")}` });
    }

    const todo = rows.filter((r) => r.status !== "proven" && r.demand > 0);
    if (todo.length) {
      section(root, "Next moves");
      const ul = root.createEl("ul");
      for (const r of todo.slice(0, 5)) {
        ul.createEl("li", {
          text: r.status === "no proof"
            ? `${r.skill.name}: ${r.demand} jobs ask for it and nothing proves it — link a project, class or STAR story to it, or build a small project.`
            : `${r.skill.name}: ${r.demand} jobs ask for it; only ${r.proof} piece${r.proof === 1 ? "" : "s"} of proof — add a project or story.`,
        });
      }
    }
  }
}
