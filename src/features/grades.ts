import { debounce, ItemView, TFile, WorkspaceLeaf } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { bars, openView, section, tile } from "./ui";
import { computeGpa, DEFAULT_CREDITS, gradePoints, neededOnFinal, neededTermGpa, toClass } from "../lib/gpa";
import { notesOfType } from "../vaultData";

export const GRADES_VIEW = "co-grades-view";

/** #13 — Grades by term, GPA, and "what do I need" calculators. Grades live in class notes' frontmatter. */
export function registerGrades(plugin: ClaudeObsidianPlugin) {
  plugin.registerView(GRADES_VIEW, (leaf) => new GradesView(leaf, plugin));
  plugin.addCommand({ id: "open-grades", name: "Open grades & GPA", callback: () => openView(plugin, GRADES_VIEW) });
  plugin.settingSections.push((tab) => {
    tab.heading("Grades & GPA");
    tab.number("Points for A+", "4.0 at most US schools; some give 4.3.", "gpaAPlus");
  });
}

class GradesView extends ItemView {
  private root!: HTMLElement;
  private scheduleRender = debounce(() => this.render(), 400, true);

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeObsidianPlugin) {
    super(leaf);
  }
  getViewType() { return GRADES_VIEW; }
  getDisplayText() { return "Grades & GPA"; }
  getIcon() { return "graduation-cap"; }

  async onOpen() {
    this.root = this.containerEl.children[1] as HTMLElement;
    this.root.addClass("co-analytics");
    this.registerEvent(
      this.app.metadataCache.on("changed", (_f, _d, cache) => {
        if (String(cache.frontmatter?.type ?? "").toLowerCase() === "class") this.scheduleRender();
      })
    );
    this.render();
  }

  private render() {
    const root = this.root;
    // Keep focus/scroll stable while the user is typing a grade.
    if (root.contains(document.activeElement) && (document.activeElement as HTMLElement).tagName === "INPUT") return;
    const scroll = root.scrollTop;
    root.empty();
    const aPlus = this.plugin.settings.gpaAPlus || 4.0;
    const notes = notesOfType(this.app, "class").filter((n) => !/templates\//i.test(n.file.path));
    const classes = notes.map((n) => toClass(n.file.path, n.fm));
    const r = computeGpa(classes, aPlus);

    root.createEl("h2", { text: "Grades & GPA" });
    const tiles = root.createDiv("co-an-tiles");
    tile(tiles, r.cumulative === null ? "–" : r.cumulative.toFixed(2), "cumulative GPA");
    tile(tiles, String(r.gpaCredits), "credits with grades");
    tile(tiles, String(r.earnedCredits), "credits completed");
    tile(tiles, String(r.inProgress.length), "classes in progress");

    if (r.gpaCredits === 0) {
      root.createDiv({
        cls: "co-callout",
        text: "No grades yet. Type a grade (A, B+, 92…) in the table below, or add `grade` and `credits` to a class note's properties. Classes without `credits` count as 3.",
      });
    } else if (r.missingGrades.length) {
      root.createDiv({ cls: "co-muted", text: `${r.missingGrades.length} completed class${r.missingGrades.length === 1 ? " has" : "es have"} no grade yet and aren't in the GPA.` });
    }

    const graded = r.terms.filter((t) => t.gpa !== null);
    if (graded.length) bars(root, graded.map((t) => [t.term, t.gpa!]), 4, "GPA by term", (n) => n.toFixed(2));

    for (const t of [...r.terms].reverse()) {
      section(root, t.term, t.gpa === null ? undefined : `Term GPA ${t.gpa.toFixed(2)} · ${t.gpaCredits} graded credits`);
      const table = root.createEl("table", { cls: "co-an-table" });
      const head = table.createEl("thead").createEl("tr");
      ["Class", "Status", "Credits", "Grade", "Points"].forEach((h) => head.createEl("th", { text: h }));
      const body = table.createEl("tbody");
      for (const c of t.classes) {
        const tr = body.createEl("tr");
        const link = tr.createEl("td").createEl("a", { text: c.name, cls: "internal-link" });
        link.onclick = () => this.app.workspace.openLinkText(c.path, "", false);
        tr.createEl("td", { text: c.status || "–" });
        this.editable(tr.createEl("td"), c.path, "credits", String(c.credits), String(DEFAULT_CREDITS));
        this.editable(tr.createEl("td"), c.path, "grade", c.grade, c.status === "active" ? "in progress" : "add");
        const gp = gradePoints(c.grade, aPlus);
        tr.createEl("td", { text: gp === null ? "–" : gp.toFixed(1) });
      }
    }

    this.calculators(root, r);
    root.scrollTop = scroll;
  }

  /** A small input that writes the value back to the class note's frontmatter. */
  private editable(td: HTMLElement, path: string, key: "grade" | "credits", value: string, placeholder: string) {
    const input = td.createEl("input", { type: "text", value: key === "credits" && value === String(DEFAULT_CREDITS) ? "" : value, cls: "co-grade-input" });
    input.placeholder = placeholder;
    input.size = key === "credits" ? 3 : 6;
    input.onchange = async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return;
      const v = input.value.trim();
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        if (key === "credits") {
          if (v === "") delete fm.credits;
          else if (!isNaN(Number(v))) fm.credits = Number(v);
        } else fm.grade = v.toUpperCase();
      });
      input.blur();
      this.scheduleRender();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    input.onblur = () => this.scheduleRender();
  }

  private calculators(root: HTMLElement, r: ReturnType<typeof computeGpa>) {
    section(root, "What do I need on the final?");
    const f = root.createDiv("co-calc");
    const cur = numberField(f, "Current grade %", "85");
    const w = numberField(f, "Final is worth %", "25");
    const tgt = numberField(f, "Target %", "90");
    const out = f.createDiv({ cls: "co-calc-out" });
    const update = () => {
      const need = neededOnFinal(Number(cur.value), Number(w.value), Number(tgt.value));
      out.setText(
        need === null ? "Enter numbers above." : need > 100 ? `You'd need ${need}% — not reachable without extra credit.` : need <= 0 ? "You've already locked it in." : `You need ${need}% on the final.`
      );
    };
    [cur, w, tgt].forEach((i) => (i.oninput = update));
    update();

    section(root, "What GPA do I need next?");
    const g = root.createDiv("co-calc");
    const target = numberField(g, "Target cumulative GPA", "3.5");
    const credits = numberField(g, "Credits next term", "15");
    const out2 = g.createDiv({ cls: "co-calc-out" });
    const update2 = () => {
      const need = neededTermGpa(r, Number(target.value), Number(credits.value));
      out2.setText(
        need === null ? "Enter numbers above." : need > 4 ? `You'd need ${need} — not reachable in one term; spread it over more credits.` : need <= 0 ? "Any passing grades get you there." : `You need a ${need.toFixed(2)} term GPA.`
      );
    };
    [target, credits].forEach((i) => (i.oninput = update2));
    update2();
  }
}

function numberField(parent: HTMLElement, label: string, value: string): HTMLInputElement {
  const wrap = parent.createEl("label", { cls: "co-calc-field" });
  wrap.createSpan({ text: label });
  return wrap.createEl("input", { type: "number", value });
}
