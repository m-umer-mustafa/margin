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
  const unique = [...new Map(sents.map((s) => [s.text, s])).values()].slice(0, 220);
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
      // A heading run into the next sentence ("Class vs object An object is...") is not a term.
      if (/\s(A|An|The)\s/.test(term)) continue;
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

const STOP = new Set("about above after again against because before being below between could during further having other should their there these those through under until which while would where whose".split(" "));

/**
 * Picks the word or phrase worth testing in a sentence: a year or number first,
 * then a capitalised name that is not the sentence's first word, then the longest content word.
 */
export function pickTerm(sentence) {
  const year = sentence.match(/\b(1[5-9]\d\d|20\d\d)\b/);
  if (year) return year[1];
  const names = [...sentence.matchAll(/\b[A-Z][\w'-]*(?:\s+(?:of\s+|the\s+|and\s+)?[A-Z][\w'-]*)*/g)]
    .filter((m) => m.index > 0 && m[0].length > 2 && m[0].trim().split(/\s+/).length <= 4)
    .map((m) => m[0].trim());
  if (names.length) return names.sort((a, b) => b.length - a.length)[0];
  const words = (sentence.match(/[A-Za-z][a-z-]{6,}/g) ?? []).filter((w) => !STOP.has(w.toLowerCase()));
  return words.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Keyless fill-in-the-blank cards for notes without definitions (history, essays, reports). */
export function clozeCards(ideas, max = 12) {
  const cards = [];
  const used = new Set();
  for (const idea of ideas) {
    const { page } = idea;
    const text = idea.text.replace(/^\d+(\.\d+)*\s+/, ""); // drop section numbers like "3.2 "
    const words = text.split(/\s+/).length;
    if (words < 8 || words > 45) continue;
    // Full sentences only: skip bullet lists, headings and questions.
    if (/[\u2022\u25AA\u25CF\u25E6\u2023]|:\s*$/.test(text) || !/[.!]["\u201D)]?$/.test(text.trim())) continue;
    const term = pickTerm(text);
    if (!term || used.has(term.toLowerCase())) continue;
    used.add(term.toLowerCase());
    cards.push({ front: `Fill in the blank: ${text.replace(term, "_____")}`, back: `${term}. ${text}`, page });
    if (cards.length >= max) break;
  }
  return cards;
}