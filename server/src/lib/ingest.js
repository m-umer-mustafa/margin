import { extractText, getDocumentProxy } from "unpdf";
import { Card, Chunk, Doc } from "../models/index.js";
import { embed } from "../ai/embeddings.js";
import { generateCards } from "../ai/claude.js";
import { chunkPages, clean } from "./text.js";
import { definitionCards, keyIdeas } from "./extractive.js";

/** Turns an uploaded file into [{ page, text }]. PDFs keep real page numbers. */
export async function readPages(file) {
  const name = file.originalname.toLowerCase();
  if (file.mimetype === "application/pdf" || name.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map((t, i) => ({ page: i + 1, text: clean(t) })).filter((p) => p.text.length > 0);
  }
  // Plain text or Markdown: treat every ~450 words as a "page" so citations stay useful.
  const words = clean(file.buffer.toString("utf8")).split(/\s+/);
  const pages = [];
  for (let i = 0; i < words.length; i += 450) pages.push({ page: pages.length + 1, text: words.slice(i, i + 450).join(" ") });
  return pages;
}

/**
 * The indexing pipeline: chunk -> embed -> store -> key ideas -> flashcards.
 * Runs in the background; the document's status tells the UI when it is ready.
 */
export async function ingestDocument(doc, pages, { key } = {}) {
  try {
    const chunks = chunkPages(pages);
    if (!chunks.length) throw new Error("No readable text found. Is this a scanned PDF?");
    const vectors = await embed(chunks.map((c) => c.text));
    await Chunk.insertMany(
      chunks.map((c, i) => ({ notebook: doc.notebook, document: doc._id, page: c.page, text: c.text, embedding: vectors[i] })),
    );
    const ideas = await keyIdeas(chunks, 5);

    let cards = await generateCards(doc.title, pages, { key });
    let source = "claude";
    if (!cards.length) {
      cards = definitionCards(chunks);
      source = "extractive";
    }
    await Card.insertMany(cards.map((c) => ({ ...c, notebook: doc.notebook, document: doc._id, source })));

    await Doc.updateOne(
      { _id: doc._id },
      {
        status: "ready",
        pageCount: pages.length,
        wordCount: pages.reduce((s, p) => s + p.text.split(/\s+/).length, 0),
        chunkCount: chunks.length,
        keyIdeas: ideas,
      },
    );
    console.log(`[ingest] "${doc.title}": ${chunks.length} chunks, ${cards.length} ${source} cards`);
  } catch (error) {
    console.error("[ingest] failed:", error);
    await Doc.updateOne({ _id: doc._id }, { status: "failed", error: error.message });
  }
}
