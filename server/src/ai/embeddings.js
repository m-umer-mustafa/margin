import { pipeline, env } from "@huggingface/transformers";
import path from "node:path";

env.cacheDir = process.env.MODEL_CACHE_DIR || path.resolve(".cache/models");

const MODEL = "Xenova/all-MiniLM-L6-v2";
let extractorPromise = null;

/** Loads the embedding model once; later calls reuse it. */
export function warmUp() {
  extractorPromise ??= pipeline("feature-extraction", MODEL, {
    dtype: "q8",
    // The free host has 512 MB and a fraction of one CPU. ONNX's memory arena keeps every
    // peak allocation reserved, and by default it starts a thread per host core (dozens on a
    // shared Linux box), each with its own buffers. One thread, no arena.
    session_options: {
      enableCpuMemArena: false,
      enableMemPattern: false,
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
      executionMode: "sequential",
    },
  });
  return extractorPromise;
}

/** Embeds strings into L2-normalised 384-d vectors (plain arrays, ready for MongoDB). */
export async function embed(texts, { batchSize = 8, onProgress } = {}) {
  const extractor = await warmUp();
  const out = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const t = await extractor(batch, { pooling: "mean", normalize: true });
    const [rows, dims] = t.dims;
    for (let r = 0; r < rows; r++) out.push(Array.from(t.data.subarray(r * dims, (r + 1) * dims)));
    t.dispose?.();
    await onProgress?.(Math.min(i + batchSize, texts.length), texts.length);
    // Breathe between batches: on a fraction of a CPU this lets page requests through.
    await new Promise((r) => setTimeout(r, 100));
  }
  return out;
}

export async function embedOne(text) {
  return (await embed([text]))[0];
}

export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
