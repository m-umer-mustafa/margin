import { cosine } from "../ai/embeddings.js";
import { tokens } from "./text.js";

/** Okapi BM25 scores for every chunk against the query. */
export function bm25(query, chunks, k1 = 1.4, b = 0.75) {
  const docs = chunks.map((c) => tokens(c.text));
  const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const q = [...new Set(tokens(query))];
  return docs.map((d) => {
    const tf = new Map();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg)));
    }
    return score;
  });
}

/**
 * Hybrid retrieval: ranks chunks by embedding similarity and by BM25 separately,
 * then merges the two rankings with Reciprocal Rank Fusion (k = 60). Semantic
 * search finds paraphrases; BM25 rescues exact terms like acronyms and names.
 */
export function hybridSearch(queryVector, query, chunks, topK = 5) {
  if (!chunks.length) return [];
  const sem = chunks.map((c, i) => ({ i, s: cosine(queryVector, c.embedding) })).sort((a, b) => b.s - a.s);
  const kw = bm25(query, chunks)
    .map((s, i) => ({ i, s }))
    .sort((a, b) => b.s - a.s);
  const fused = new Map();
  sem.forEach(({ i }, rank) => fused.set(i, (fused.get(i) ?? 0) + 1 / (60 + rank)));
  kw.forEach(({ i, s }, rank) => {
    if (s > 0) fused.set(i, (fused.get(i) ?? 0) + 1 / (60 + rank));
  });
  const semScore = new Map(sem.map(({ i, s }) => [i, s]));
  return [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([i, score]) => ({ ...chunks[i], score, similarity: semScore.get(i) }));
}
