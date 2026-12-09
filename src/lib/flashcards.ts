// Pure helpers for inline flashcards (Spaced Repetition plugin "Q::A" format) and the quiz queue.

export interface Card {
  question: string;
  answer: string;
  source?: string; // note path
}

/** Parses single-line cards: "Q::A" (and "Q:::A", which is also shown reversed). Ignores code blocks and SR comments. */
export function parseCards(text: string, source?: string): Card[] {
  const cards: Card[] = [];
  let inCode = false;
  for (const raw of text.split("\n")) {
    if (/^\s*```/.test(raw)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const line = raw.replace(/<!--SR:.*?-->/g, "").replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();
    const rev = line.match(/^(.+?):::(.+)$/);
    const one = rev ? null : line.match(/^(.+?)::(.+)$/);
    const m = rev ?? one;
    if (!m) continue;
    const q = m[1].trim();
    const a = m[2].trim();
    // Skip Dataview inline fields like "status:: done" (single word key, no question-like text).
    if (!rev && /^[\w-]+$/.test(q) && q.length < 20) continue;
    if (!q || !a) continue;
    cards.push({ question: q, answer: a, source });
    if (rev) cards.push({ question: a, answer: q, source });
  }
  return cards;
}

/** "[[MIST 4610 Data Mining]]" or "MIST 4610" → "mist-4610-data-mining". */
export function deckSlug(name: string): string {
  return name
    .replace(/^\[\[|\]\]$/g, "")
    .split("|")[0]
    .split("/")
    .pop()!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The cards from an AI reply's "## Flashcards" section (or any Q::A lines if no section), one per line. */
export function cardLines(reply: string): string[] {
  const m = reply.match(/^##\s+Flashcards\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  const text = m ? m[1] : reply;
  return parseCards(text)
    .filter((_, i, all) => i === 0 || all[i - 1].question !== _.answer || all[i - 1].answer !== _.question) // drop reversed twins
    .map((c) => `${c.question}::${c.answer}`);
}

/** Body for an inline "## Flashcards" section: a deck tag line, then the cards. */
export function inlineSectionBody(tag: string, lines: string[]): string {
  return [`#${tag}`, "", ...lines].join("\n");
}

/** Quiz order: shuffle, then cards marked "Again" come back after `gap` other cards. */
export class QuizQueue {
  private queue: Card[];
  readonly total: number;
  gotIt = 0;
  again = 0;
  private missed = new Set<Card>();

  constructor(cards: Card[], random: () => number = Math.random, private gap = 3) {
    this.queue = [...cards];
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.total = cards.length;
  }

  get current(): Card | undefined {
    return this.queue[0];
  }
  get remaining(): number {
    return this.queue.length;
  }
  get done(): boolean {
    return this.queue.length === 0;
  }
  /** Cards the user missed at least once, in the order first missed. */
  get missedCards(): Card[] {
    return [...this.missed];
  }

  markGotIt() {
    const c = this.queue.shift();
    if (c && !this.missed.has(c)) this.gotIt++;
  }

  markAgain() {
    const c = this.queue.shift();
    if (!c) return;
    this.again++;
    this.missed.add(c);
    this.queue.splice(Math.min(this.gap, this.queue.length), 0, c);
  }
}
