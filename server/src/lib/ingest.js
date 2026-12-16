import { Worker } from "node:worker_threads";
import { Card, Chunk, Doc } from "../models/index.js";
import { embed } from "../ai/embeddings.js";
import { generateCards } from "../ai/claude.js";
import { chunkPages, clean } from "./text.js";
import { clozeCards, definitionCards, keyIdeas } from "./extractive.js";

/** pdf.js parsing is synchronous, so it runs in a worker and the server keeps answering requests. */
function extractPdfText(buffer) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pdf-worker.js", import.meta.url), {
      workerData: buffer,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    worker.once("message", (text) => {
      resolve(text);
      worker.terminate();
    });
    worker.once("error", reject);
    worker.once("exit", (code) => code !== 0 && reject(new Error(`The PDF reader stopped (code ${code}).`)));
  });
}

/** Turns an uploaded file into [{ page, text }]. PDFs keep real page numbers. */
export async function readPages(file) {
  const name = file.originalname.toLowerCase();
  if (file.mimetype === "application/pdf" || name.endsWith(".pdf")) {
    const text = await extractPdfText(file.buffer);
    return text.map((t, i) => ({ page: i + 1, text: clean(t) })).filter((p) => p.text.length > 0);
  }
  // Plain text or Markdown: treat every ~450 words as a "page" so citations stay useful.
  const words = clean(file.buffer.toString("utf8")).split(/\s+/);
  const pages = [];
  for (let i = 0; i < words.length; i += 450) pages.push({ page: pages.length + 1, text: words.slice(i, i + 450).join(" ") });
  return pages;
}

const mb = () => Math.round(process.memoryUsage().rss / 1048576);
let lastLogged = "";
const stage = (doc, stage, progress) => {
  if (stage !== lastLogged) {
    lastLogged = stage;
    console.log(`[ingest] ${stage} (rss ${mb()} MB)`);
  }
  return Doc.updateOne({ _id: doc._id }, { stage, progress }).catch(() => {});
};

/**
 * The indexing pipeline: chunk -> embed -> store -> key ideas -> flashcards.
 * Runs in the background; the document's stage and progress tell the UI how far it is.
 */
export async function ingestDocument(doc, pages, { key } = {}) {
  try {
    const chunks = chunkPages(pages);
    if (!chunks.length) throw new Error("No readable text found. Is this a scanned PDF?");
    await stage(doc, "embedding", 0);
    let lastSaved = 0;
    const vectors = await embed(
      chunks.map((c) => c.text),
      {
        // Embedding is most of the work, so it maps to 0-80% of the bar.
        onProgress: async (done, total) => {
          const pct = Math.round((done / total) * 80);
          if (pct - lastSaved >= 4 || done === total) {
            if (Math.floor(pct / 16) !== Math.floor(lastSaved / 16)) console.log(`[ingest] embedded ${done}/${total} (rss ${mb()} MB)`);
            lastSaved = pct;
            await stage(doc, "embedding", pct);
          }
        },
      },
    );
    await Chunk.insertMany(
      chunks.map((c, i) => ({ notebook: doc.notebook, document: doc._id, page: c.page, text: c.text, embedding: vectors[i] })),
    );
    vectors.length = 0;

    await stage(doc, "ideas", 85);
    const ideas = await keyIdeas(chunks, 12);

    await stage(doc, "cards", 93);
    let cards = await generateCards(doc.title, pages, { key });
    let source = "claude";
    if (!cards.length) {
      // Definition-style notes give "What is X?" cards; everything else (history, essays)
      // gets fill-in-the-blank cards made from its most representative sentences.
      cards = definitionCards(chunks);
      if (cards.length < 5) cards = [...cards, ...clozeCards(ideas, 12 - cards.length)];
      source = "extractive";
    }
    await Card.insertMany(cards.map((c) => ({ ...c, notebook: doc.notebook, document: doc._id, source })));

    await Doc.updateOne(
      { _id: doc._id },
      {
        status: "ready",
        stage: "done",
        progress: 100,
        pageCount: pages.length,
        wordCount: pages.reduce((s, p) => s + p.text.split(/\s+/).length, 0),
        chunkCount: chunks.length,
        keyIdeas: ideas.slice(0, 5),
      },
    );
    console.log(`[ingest] "${doc.title}": ${chunks.length} chunks, ${cards.length} ${source} cards (rss ${mb()} MB)`);
  } catch (error) {
    console.error("[ingest] failed:", error);
    await Doc.updateOne({ _id: doc._id }, { status: "failed", error: error.message });
  }
}

// One document at a time: two embedding runs in parallel can push the 512 MB host over its limit.
let queue = Promise.resolve();
export function enqueueIngest(doc, file, opts) {
  queue = queue.then(async () => {
    let pages;
    try {
      await stage(doc, "reading", 0);
      pages = await readPages(file);
    } catch (error) {
      console.error("[ingest] could not read file:", error);
      await Doc.updateOne({ _id: doc._id }, { status: "failed", error: "Could not read this file. Is it a valid PDF?" });
      return;
    }
    await ingestDocument(doc, pages, opts);
  });
  return queue;
}

/** On boot, anything still "processing" was cut off by a restart and will never finish. */
export function failInterrupted() {
  return Doc.updateMany(
    { status: "processing" },
    { status: "failed", error: "Indexing was interrupted. Remove this file and upload it again." },
  );
}
