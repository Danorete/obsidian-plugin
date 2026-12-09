import { App, FuzzySuggestModal, getAllTags, Modal, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { Card, cardLines, deckSlug, inlineSectionBody, parseCards, QuizQueue } from "../lib/flashcards";
import { replaceSection, sectionText } from "../lib/sections";

/** #11 — Writes AI flashcards into the note itself as a "## Flashcards" section tagged with the class deck. */
export async function writeInlineFlashcards(plugin: ClaudeObsidianPlugin, file: TFile, reply: string) {
  const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  const deck = deckSlug(String(fm.class ?? fm.course ?? file.basename)) || "general";
  const lines = cardLines(reply);
  if (!lines.length) throw new Error("The AI reply had no Question::Answer lines.");
  const quiz = reply.match(/^##\s+Practice quiz\s*\n([\s\S]*)$/m)?.[1]?.trim() ?? "";
  await plugin.app.vault.process(file, (content) => {
    // Keep cards the user already had (and their SR scheduling comments) — only add new questions.
    const existing = sectionText(content, "## Flashcards");
    const have = new Set(parseCards(existing).map((c) => c.question.toLowerCase()));
    const fresh = lines.filter((l) => !have.has(l.split("::")[0].trim().toLowerCase()));
    const body = existing ? [existing, ...fresh].join("\n") : inlineSectionBody(`flashcards/${deck}`, fresh);
    let out = replaceSection(content, "## Flashcards", body, "## Original notes");
    if (quiz) out = replaceSection(out, "## Practice quiz", quiz, "## Original notes");
    return out;
  });
}

/** Quiz commands: on the current note's cards, or on a whole deck (#flashcards/...). */
export function registerFlashcardQuiz(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "quiz-current-note",
    name: "Quiz me on this note's flashcards",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") return false;
      if (!checking) quizFiles(plugin, [file], file.basename);
      return true;
    },
  });
  plugin.addCommand({
    id: "quiz-deck",
    name: "Quiz me on a flashcard deck",
    callback: () => {
      const decks = findDecks(plugin.app);
      if (!decks.size) return new Notice("No notes tagged #flashcards yet.");
      new DeckPicker(plugin.app, decks, (tag) => quizFiles(plugin, decks.get(tag)!, tag)).open();
    },
  });
}

/** Map of deck tag (e.g. "#flashcards/stats-101") → notes that carry it. "#flashcards" (all) is included. */
function findDecks(app: App): Map<string, TFile[]> {
  const decks = new Map<string, TFile[]>();
  for (const file of app.vault.getMarkdownFiles()) {
    const cache = app.metadataCache.getFileCache(file);
    const tags = cache ? (getAllTags(cache) ?? []) : [];
    const deckTags = new Set(tags.map((t) => t.toLowerCase()).filter((t) => t === "#flashcards" || t.startsWith("#flashcards/")));
    if (!deckTags.size) continue;
    deckTags.add("#flashcards");
    for (const t of deckTags) {
      if (!decks.has(t)) decks.set(t, []);
      decks.get(t)!.push(file);
    }
  }
  return decks;
}

async function quizFiles(plugin: ClaudeObsidianPlugin, files: TFile[], label: string) {
  const cards: Card[] = [];
  for (const f of files) cards.push(...parseCards(await plugin.app.vault.cachedRead(f), f.path));
  if (!cards.length) return new Notice("No Question::Answer cards found.");
  new QuizModal(plugin.app, plugin, new QuizQueue(cards), label).open();
}

class DeckPicker extends FuzzySuggestModal<string> {
  constructor(app: App, private decks: Map<string, TFile[]>, private onPick: (tag: string) => void) {
    super(app);
    this.setPlaceholder("Pick a deck");
  }
  getItems() {
    return [...this.decks.keys()].sort();
  }
  getItemText(tag: string) {
    const n = this.decks.get(tag)!.length;
    return `${tag}  (${n} note${n === 1 ? "" : "s"})`;
  }
  onChooseItem(tag: string) {
    this.onPick(tag);
  }
}

class QuizModal extends Modal {
  private revealed = false;

  constructor(app: App, private plugin: ClaudeObsidianPlugin, private q: QuizQueue, private label: string) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("co-quiz");
    this.titleEl.setText(`Quiz: ${this.label}`);
    this.modalEl.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || this.q.done) return;
      if (!this.revealed && (e.key === " " || e.key === "Enter")) this.reveal();
      else if (this.revealed && (e.key === "1" || e.key === "Enter")) this.answer(true);
      else if (this.revealed && e.key === "2") this.answer(false);
      else return;
      e.preventDefault();
    });
    this.render();
  }

  private reveal() {
    this.revealed = true;
    this.render();
  }

  private answer(gotIt: boolean) {
    gotIt ? this.q.markGotIt() : this.q.markAgain();
    this.revealed = false;
    this.render();
  }

  private render() {
    const el = this.contentEl;
    el.empty();
    if (this.q.done) return this.renderSummary();
    const card = this.q.current!;
    el.createDiv({ cls: "co-quiz-progress", text: `${this.q.remaining} left · ${this.q.gotIt} right first try` });
    el.createDiv({ cls: "co-quiz-q", text: card.question });
    if (!this.revealed) {
      const b = el.createEl("button", { text: "Show answer (Space)", cls: "mod-cta" });
      b.onclick = () => this.reveal();
      return;
    }
    el.createDiv({ cls: "co-quiz-a", text: card.answer });
    if (card.source) {
      const src = el.createEl("a", { cls: "co-quiz-src", text: card.source.split("/").pop()!.replace(/\.md$/, "") });
      src.onclick = () => {
        this.app.workspace.openLinkText(card.source!, "", "tab");
      };
    }
    const row = el.createDiv({ cls: "co-quiz-buttons" });
    row.createEl("button", { text: "Got it (1)", cls: "mod-cta" }).onclick = () => this.answer(true);
    row.createEl("button", { text: "Again (2)" }).onclick = () => this.answer(false);
  }

  private renderSummary() {
    const el = this.contentEl;
    const pct = this.q.total ? Math.round((this.q.gotIt / this.q.total) * 100) : 0;
    el.createDiv({ cls: "co-quiz-q", text: `Done! ${this.q.gotIt} of ${this.q.total} right first try (${pct}%).` });
    const missed = this.q.missedCards;
    if (missed.length) {
      el.createEl("h4", { text: "Review these" });
      const ul = el.createEl("ul");
      for (const c of missed) ul.createEl("li", { text: `${c.question} — ${c.answer}` });
    }
    el.createEl("button", { text: "Close", cls: "mod-cta" }).onclick = () => this.close();
  }

  onClose() {
    this.contentEl.empty();
  }
}
