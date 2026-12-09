import { test } from "node:test";
import assert from "node:assert/strict";
import { cardLines, deckSlug, inlineSectionBody, parseCards, QuizQueue } from "../src/lib/flashcards";

test("parseCards reads Q::A and Q:::A, skips code, SR comments and dataview fields", () => {
  const text = [
    "#flashcards/stats",
    "- What is a p-value?::Probability of data at least this extreme if H0 is true <!--SR:!2026-12-01,3,250-->",
    "Mean:::Average of values",
    "status:: done",
    "```",
    "a::b",
    "```",
  ].join("\n");
  const cards = parseCards(text, "x.md");
  assert.deepEqual(cards.map((c) => [c.question, c.answer]), [
    ["What is a p-value?", "Probability of data at least this extreme if H0 is true"],
    ["Mean", "Average of values"],
    ["Average of values", "Mean"],
  ]);
  assert.equal(cards[0].source, "x.md");
});

test("deckSlug handles links and aliases", () => {
  assert.equal(deckSlug("[[MIST 4610 Data Mining|MIST]]"), "mist-4610-data-mining");
  assert.equal(deckSlug("Classes/Stats 101"), "stats-101");
});

test("cardLines pulls cards from the Flashcards section only", () => {
  const reply = "## Flashcards\nWhat is SQL?::A query language\nJOIN?::Combines tables\n\n## Practice quiz\n1. Q::not a card";
  assert.deepEqual(cardLines(reply), ["What is SQL?::A query language", "JOIN?::Combines tables"]);
  assert.equal(inlineSectionBody("flashcards/x", ["a::b"]), "#flashcards/x\n\na::b");
});

test("QuizQueue requeues 'again' cards and counts first-try correct", () => {
  const cards = [1, 2, 3, 4, 5].map((n) => ({ question: `q${n}`, answer: `a${n}` }));
  const q = new QuizQueue(cards, () => 0.999, 2); // random≈1 keeps original order
  assert.equal(q.current!.question, "q1");
  q.markAgain(); // q1 goes after 2 cards
  assert.deepEqual([q.current!.question, q.remaining], ["q2", 5]);
  q.markGotIt();
  q.markGotIt(); // q3
  assert.equal(q.current!.question, "q1");
  q.markGotIt(); // q1 right on retry — not first-try
  q.markGotIt();
  q.markGotIt();
  assert.ok(q.done);
  assert.equal(q.gotIt, 4);
  assert.equal(q.again, 1);
  assert.deepEqual(q.missedCards.map((c) => c.question), ["q1"]);
});
