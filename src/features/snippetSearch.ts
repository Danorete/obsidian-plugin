import { App, Notice, SuggestModal, TAbstractFile, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { extractSnippets, Snippet } from "../lib/snippets";
import { splitList } from "../settings";

/** #7 — Search, filter and copy fenced code blocks from the whole vault. */
export function registerSnippetSearch(plugin: ClaudeObsidianPlugin) {
  const index = new SnippetIndex(plugin);
  plugin.addCommand({
    id: "search-code-snippets",
    name: "Search code snippets",
    callback: async () => new SnippetModal(plugin.app, await index.all()).open(),
  });
  // Keep the cache fresh: drop entries for changed files; they're re-read on next search.
  const drop = (f: TAbstractFile) => index.invalidate(f.path);
  plugin.registerEvent(plugin.app.vault.on("modify", drop));
  plugin.registerEvent(plugin.app.vault.on("delete", drop));
  plugin.registerEvent(plugin.app.vault.on("rename", (f, oldPath) => { drop(f); index.invalidate(oldPath); }));
}

class SnippetIndex {
  private cache = new Map<string, Snippet[]>();
  private settingsKey = "";

  constructor(private plugin: ClaudeObsidianPlugin) {}

  invalidate(path: string) {
    this.cache.delete(path);
  }

  async all(): Promise<Snippet[]> {
    const s = this.plugin.settings;
    const key = `${s.snippetExcludedFolders}|${s.snippetMinLines}`;
    if (key !== this.settingsKey) {
      this.cache.clear(); // settings changed
      this.settingsKey = key;
    }
    const excluded = splitList(s.snippetExcludedFolders).map((f) => f.replace(/\/+$/, "") + "/");
    const files = this.plugin.app.vault
      .getMarkdownFiles()
      .filter((f) => !excluded.some((ex) => f.path.startsWith(ex)));

    const out: Snippet[] = [];
    for (const f of files) {
      let snippets = this.cache.get(f.path);
      if (!snippets) {
        snippets = extractSnippets(await this.plugin.app.vault.cachedRead(f), f.path, s.snippetMinLines);
        this.cache.set(f.path, snippets);
      }
      out.push(...snippets);
    }
    return out;
  }
}

class SnippetModal extends SuggestModal<Snippet> {
  private lang = "all";

  constructor(app: App, private snippets: Snippet[]) {
    super(app);
    this.setPlaceholder(`Search ${snippets.length} code snippets…`);
    this.limit = 100;
    this.setInstructions([
      { command: "↵", purpose: "copy" },
      { command: "shift ↵", purpose: "open note at snippet" },
      { command: "esc", purpose: "close" },
    ]);
    this.buildLanguagePills();
    // Shift+Enter → open the source note instead of copying.
    this.scope.register(["Shift"], "Enter", (evt) => {
      const chooser = (this as unknown as { chooser?: { useSelectedItem(e: KeyboardEvent): void } }).chooser;
      chooser?.useSelectedItem(evt);
      return false;
    });
  }

  private buildLanguagePills() {
    const counts = new Map<string, number>();
    this.snippets.forEach((s) => counts.set(s.lang, (counts.get(s.lang) ?? 0) + 1));
    const langs = ["all", ...Array.from(counts.keys()).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)).slice(0, 10)];

    const bar = createDiv("co-snippet-pills");
    this.inputEl.insertAdjacentElement("afterend", bar);
    for (const lang of langs) {
      const pill = bar.createEl("button", {
        text: lang === "all" ? `all (${this.snippets.length})` : `${lang} (${counts.get(lang)})`,
        cls: "co-pill",
      });
      if (lang === this.lang) pill.addClass("is-active");
      pill.onclick = () => {
        this.lang = lang;
        bar.querySelectorAll(".co-pill").forEach((p) => p.removeClass("is-active"));
        pill.addClass("is-active");
        this.inputEl.dispatchEvent(new Event("input")); // re-run the search
        this.inputEl.focus();
      };
    }
  }

  getSuggestions(query: string): Snippet[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.snippets.filter((s) => {
      if (this.lang !== "all" && s.lang !== this.lang) return false;
      const hay = `${s.lang} ${s.path} ${s.heading} ${s.code}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }

  renderSuggestion(s: Snippet, el: HTMLElement) {
    el.addClass("co-snippet");
    const head = el.createDiv("co-snippet-head");
    head.createSpan({ text: s.lang, cls: "co-lang" });
    head.createSpan({ text: s.path.replace(/\.md$/, "") + (s.heading ? ` › ${s.heading}` : ""), cls: "co-src" });
    const lines = s.code.split("\n");
    el.createEl("pre", { text: lines.slice(0, 6).join("\n") + (lines.length > 6 ? "\n…" : ""), cls: "co-preview" });
  }

  async onChooseSuggestion(s: Snippet, evt: MouseEvent | KeyboardEvent) {
    if (evt.shiftKey) {
      const file = this.app.vault.getAbstractFileByPath(s.path);
      if (file instanceof TFile) {
        await this.app.workspace.getLeaf(false).openFile(file, { eState: { line: s.line } });
      }
      return;
    }
    await navigator.clipboard.writeText(s.code);
    new Notice(`Copied ${s.lang} snippet (${s.code.split("\n").length} lines).`);
  }
}
