import { cosine, embed } from "../ai/embeddings.js";
import { sentences, tokens } from "./text.js";

/**
 * Keyless fallback answer: scores every sentence of the retrieved passages
 * against the question and returns the best few, each cited to its passage.
 */
export async function extractiveAnswer(questionVector, sources, maxSentences = 4, question = "") {
  const cands = sources.flatMap((s, idx) => sentences(s.text).map((text) => ({ text, idx })));
  if (!cands.length) return "I could not find anything about that in your notes.";
  const vecs = await embed(cands.map((c) => c.text));
  // A small lexical boost for sentences sharing word stems with the question
  // ("starving" ~ "starvation"), which pure embeddings sometimes under-rate.
  const stems = [...new Set(tokens(question).filter((t) => t.length > 3).map((t) => t.slice(0, 5)))];
  const ranked = cands
    .map((c, i) => {
      const words = tokens(c.text);
      const overlap = stems.filter((s) => words.some((w) => w.startsWith(s))).length;
      return { ...c, score: cosine(questionVector, vecs[i]) + 0.04 * overlap };
    })
    .sort((a, b) => b.score - a.score);
  if (ranked[0].score < 0.25) return "Your notes do not seem to cover this. Try rephrasing, or upload the relevant chapter.";
  const picked = [];
  for (const r of ranked) {
    if (picked.length >= maxSentences || r.score < Math.max(0.3, ranked[0].score - 0.3)) break;
    if (picked.some((p) => p.text === r.text)) continue;
    picked.push(r);
  }
  // Keep the original reading order so the answer flows naturally.
  picked.sort((a, b) => a.idx - b.idx);
  return `From your notes:\n\n${picked.map((p) => `- ${p.text} [${p.idx + 1}]`).join("\n")}`;
}

/**
 * Key ideas: sentences closest to the document's centroid are the most
 * representative ones (a simple embedding-based alternative to TextRank).
 */
export async function keyIdeas(chunks, count = 5) {
  const sents = chunks.flatMap((c) => sentences(c.text).map((text) => ({ text, page: c.page })));
  if (!sents.length) return [];
  const unique = [...new Map(sents.map((s) => [s.text, s])).values()].slice(0, 400);
  const vecs = await embed(unique.map((s) => s.text));
  const centroid = vecs[0].map((_, d) => vecs.reduce((sum, v) => sum + v[d], 0) / vecs.length);
  const norm = Math.hypot(...centroid);
  const c = centroid.map((x) => x / norm);
  const scored = unique.map((s, i) => ({ ...s, score: cosine(c, vecs[i]), v: vecs[i] }));
  scored.sort((a, b) => b.score - a.score);
  // Maximal marginal relevance: skip sentences too similar to ones already chosen.
  const chosen = [];
  for (const s of scored) {
    if (chosen.length >= count) break;
    if (chosen.every((x) => cosine(x.v, s.v) < 0.8)) chosen.push(s);
  }
  return chosen.map(({ text, page }) => ({ text, page }));
}

// "<article> <term> is a/an/the ..." or "<term> refers to / means / is defined as ..."
const DEF = /^(an?\s+|the\s+)?([A-Z]?[\w\s()-]{2,48}?)\s+(is|are)\s+((?:an?|the)\s.{12,260}|(?:a|the)?\s?(?:technique|scheme|state|set|unit|module|act)\b.{8,260})$|^(an?\s+|the\s+)?([A-Z]?[\w\s()-]{2,48}?)\s+(refers to|means|is defined as)\s+(.{12,260})$/i;

/** Keyless flashcards: turns definition-style sentences into question/answer pairs. */
export function definitionCards(chunks, max = 15) {
  const cards = [];
  const seen = new Set();
  for (const c of chunks) {
    for (const s of sentences(c.text)) {
      const m = s.match(DEF);
      if (!m) continue;
      const article = (m[1] ?? m[5] ?? "").trim().toLowerCase();
      const term = (m[2] ?? m[6]).trim();
      const verb = (m[3] ?? m[7]).toLowerCase();
      const key = term.toLowerCase().replace(/e?s$/, "");
      if (seen.has(key) || term.split(/\s+/).length > 6 || /^(it|this|that|there|these|they|which|its|only|each|every|two|many)\b/i.test(term)) continue;
      seen.add(key);
      // Lower-case a leading capital ("Paging" -> "paging") but leave acronyms ("CPU") alone.
      const t = term.replace(/^([A-Z])(?=[a-z])/, (x) => x.toLowerCase());
      const front = verb === "are" ? `What are ${t}?` : `What is ${article ? `${article} ` : ""}${t}?`;
      cards.push({ front, back: s, page: c.page });
      if (cards.length >= max) return cards;
    }
  }
  return cards;
}
