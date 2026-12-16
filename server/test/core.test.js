import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages, sentences, tokens } from "../src/lib/text.js";
import { bm25 } from "../src/lib/retrieval.js";
import { review } from "../src/lib/srs.js";
import { definitionCards } from "../src/lib/extractive.js";

test("sentences splits on punctuation and drops fragments", () => {
  const s = sentences("Paging removes external fragmentation. It uses frames. A TLB caches page-table entries.");
  assert.equal(s.length, 2);
});

test("chunks keep their page number and respect the size budget", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} talks about memory management in detail.`).join(" ");
  const chunks = chunkPages([{ page: 7, text }], 60, 10);
  assert.ok(chunks.length > 3);
  assert.ok(chunks.every((c) => c.page === 7));
  assert.ok(chunks.every((c) => c.text.split(/\s+/).length <= 80));
});

test("tokens removes stop words and stems plurals", () => {
  assert.deepEqual(tokens("The pages are swapped"), ["page", "swapp"]);
});

test("bm25 ranks the chunk containing the rare query term first", () => {
  const chunks = [
    { text: "Round robin uses a time quantum for each process." },
    { text: "The TLB is a cache of page table entries." },
    { text: "Processes move between ready and waiting states." },
  ];
  const scores = bm25("what does the TLB do", chunks);
  assert.equal(scores.indexOf(Math.max(...scores)), 1);
});

test("SM-2: good answers grow the interval, a lapse resets it", () => {
  let card = { ease: 2.5, interval: 0, reps: 0 };
  card = review(card, 4, 0);
  assert.equal(card.interval, 1);
  card = review(card, 4, 0);
  assert.equal(card.interval, 6);
  card = review(card, 4, 0);
  assert.equal(card.interval, 15);
  const lapsed = review(card, 0, 0);
  assert.equal(lapsed.interval, 0);
  assert.equal(lapsed.lapses, 1);
  assert.ok(lapsed.ease < card.ease);
  assert.ok(review({ ease: 1.3 }, 0, 0).ease >= 1.3);
});

test("definition sentences become flashcards", () => {
  const cards = definitionCards([
    { page: 2, text: "Thrashing is a state in which a process spends more time paging than executing. It is bad." },
  ]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].front, "What is thrashing?");
  assert.equal(cards[0].page, 2);
});
