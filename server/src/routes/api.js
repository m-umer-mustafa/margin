import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import { z } from "zod";
import { Card, Chunk, Doc, Message, Notebook } from "../models/index.js";
import { enqueueIngest } from "../lib/ingest.js";
import { hybridSearch } from "../lib/retrieval.js";
import { extractiveAnswer, pickTerm } from "../lib/extractive.js";
import { review } from "../lib/srs.js";
import { embedOne } from "../ai/embeddings.js";
import { streamAnswer } from "../ai/claude.js";
import { addKeyRoutes, claudeAvailable, serverHasKey, userKey } from "../ai/userKey.js";
import { ensureSamples, ownNotebook, requireDevice } from "../lib/device.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const router = express.Router();
router.use(userKey);
addKeyRoutes(router);

// Reject malformed ids up front instead of letting Mongoose throw a CastError.
for (const name of ["id", "docId", "cardId"]) {
  router.param(name, (_req, res, next, value) =>
    mongoose.isValidObjectId(value) ? next() : res.status(404).json({ error: "Not found." }),
  );
}

router.get("/health", (req, res) => res.json({ ok: true, claude: claudeAvailable(req.anthropicKey), serverKey: serverHasKey }));

// Everything below belongs to one browser's shelf.
router.use(requireDevice);

/** A document, if its notebook belongs to this browser. */
async function ownDoc(req, docId) {
  const doc = await Doc.findById(docId).lean();
  return doc && (await ownNotebook(req, doc.notebook, "_id")) ? doc : null;
}

/* ---------- notebooks ---------- */

router.get("/notebooks", async (req, res) => {
  await ensureSamples(req.deviceId);
  const notebooks = await Notebook.find({ owner: req.deviceId }).sort({ updatedAt: -1 }).lean();
  const ids = notebooks.map((n) => n._id);
  const [docs, due] = await Promise.all([
    Doc.aggregate([{ $match: { notebook: { $in: ids } } }, { $group: { _id: "$notebook", n: { $sum: 1 }, pages: { $sum: "$pageCount" } } }]),
    Card.aggregate([{ $match: { notebook: { $in: ids }, due: { $lte: new Date() } } }, { $group: { _id: "$notebook", n: { $sum: 1 } } }]),
  ]);
  const by = (arr) => new Map(arr.map((x) => [String(x._id), x]));
  const d = by(docs);
  const c = by(due);
  res.json(
    notebooks.map((n) => ({
      ...n,
      documents: d.get(String(n._id))?.n ?? 0,
      pages: d.get(String(n._id))?.pages ?? 0,
      due: c.get(String(n._id))?.n ?? 0,
    })),
  );
});

const notebookInput = z.object({
  title: z.string().trim().min(1).max(80),
  subject: z.string().trim().max(40).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});

router.post("/notebooks", async (req, res) => {
  const parsed = notebookInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Give the notebook a title." });
  res.status(201).json(await Notebook.create({ ...parsed.data, owner: req.deviceId }));
});

router.get("/notebooks/:id", async (req, res) => {
  const notebook = await ownNotebook(req, req.params.id).lean();
  if (!notebook) return res.status(404).json({ error: "Notebook not found." });
  const [documents, totalCards, dueCards] = await Promise.all([
    Doc.find({ notebook: notebook._id }).sort({ createdAt: -1 }).lean(),
    Card.countDocuments({ notebook: notebook._id }),
    Card.countDocuments({ notebook: notebook._id, due: { $lte: new Date() } }),
  ]);
  res.json({ ...notebook, documents, totalCards, dueCards, suggestions: await suggestionsFor(notebook._id, documents), claude: claudeAvailable(req.anthropicKey) });
});

router.delete("/notebooks/:id", async (req, res) => {
  const id = req.params.id;
  if (!(await ownNotebook(req, id, "_id"))) return res.status(404).json({ error: "Notebook not found." });
  await Promise.all([
    Notebook.deleteOne({ _id: id, owner: req.deviceId }),
    Doc.deleteMany({ notebook: id }),
    Chunk.deleteMany({ notebook: id }),
    Card.deleteMany({ notebook: id }),
    Message.deleteMany({ notebook: id }),
  ]);
  res.status(204).end();
});

/** Starter questions drawn from the notebook's own material, not a fixed list. */
async function suggestionsFor(notebookId, documents) {
  const defs = await Card.find({ notebook: notebookId, front: /^What (is|are) / }).limit(3).lean();
  const out = defs.map((c) => c.front);
  for (const d of documents) {
    if (d.status !== "ready") continue;
    for (const idea of d.keyIdeas ?? []) {
      if (out.length >= 3) return out;
      const term = pickTerm(idea.text);
      // Skip adjectives such as "American" or "Soviet"; they make odd questions.
      const adjective = term && !term.includes(" ") && /(?:ican|ian|ese|ish|ean|ic|al)$|^Soviet$/.test(term);
      const q = term && !adjective && !/^\d+$/.test(term) && `What do my notes say about ${term}?`;
      if (q && !out.includes(q)) out.push(q);
    }
  }
  return out;
}

/* ---------- documents ---------- */

router.post("/notebooks/:id/documents", upload.single("file"), async (req, res) => {
  const notebook = await ownNotebook(req, req.params.id);
  if (!notebook) return res.status(404).json({ error: "Notebook not found." });
  let file;
  let title;
  if (req.file) {
    file = req.file;
    title = req.body.title?.trim() || req.file.originalname.replace(/\.(pdf|txt|md)$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  } else {
    const parsed = z.object({ title: z.string().trim().min(1).max(120), text: z.string().min(50) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Upload a PDF, or paste at least a paragraph of text." });
    file = { originalname: "paste.txt", mimetype: "text/plain", buffer: Buffer.from(parsed.data.text) };
    title = parsed.data.title;
  }
  // Answer as soon as the bytes are here. Reading a long PDF on a small instance can take a
  // minute, and the document should be on screen (with its progress) for all of it.
  const doc = await Doc.create({ notebook: notebook._id, title, stage: "queued" });
  notebook.updatedAt = new Date();
  await notebook.save();
  enqueueIngest(doc, file, { key: req.anthropicKey }); // background, one at a time; the client polls the document status
  res.status(202).json(doc);
});

router.get("/documents/:docId", async (req, res) => {
  const doc = await ownDoc(req, req.params.docId);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  res.json(doc);
});

router.delete("/documents/:docId", async (req, res) => {
  const id = req.params.docId;
  if (!(await ownDoc(req, id))) return res.status(404).json({ error: "Document not found." });
  await Promise.all([Doc.deleteOne({ _id: id }), Chunk.deleteMany({ document: id }), Card.deleteMany({ document: id })]);
  res.status(204).end();
});

/* ---------- ask (streamed with Server-Sent Events) ---------- */

router.get("/notebooks/:id/messages", async (req, res) => {
  if (!(await ownNotebook(req, req.params.id, "_id"))) return res.status(404).json({ error: "Notebook not found." });
  res.json(await Message.find({ notebook: req.params.id }).sort({ createdAt: 1 }).limit(100).lean());
});

router.post("/notebooks/:id/ask", async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 1000);
  if (!question) return res.status(400).json({ error: "Ask a question." });
  const notebookId = req.params.id;
  if (!(await ownNotebook(req, notebookId, "_id"))) return res.status(404).json({ error: "Notebook not found." });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  try {
    const [qv, chunks, docs] = await Promise.all([
      embedOne(question),
      Chunk.find({ notebook: notebookId }).select("+embedding").lean(),
      Doc.find({ notebook: notebookId }).select("title").lean(),
    ]);
    const titles = new Map(docs.map((d) => [String(d._id), d.title]));
    const hits = hybridSearch(qv, question, chunks, 5).map((h) => ({
      document: h.document,
      docTitle: titles.get(String(h.document)) ?? "Notes",
      page: h.page,
      text: h.text,
      similarity: Math.round((h.similarity ?? 0) * 100) / 100,
    }));
    send("sources", hits);

    let answer = "";
    const mode = claudeAvailable(req.anthropicKey) ? "claude" : "extractive";
    if (!hits.length) {
      answer = "This notebook has no indexed notes yet. Upload a PDF first.";
      send("delta", answer);
    } else if (mode === "claude") {
      const recent = await Message.find({ notebook: notebookId }).sort({ createdAt: -1 }).limit(4).lean();
      const history = recent.reverse().map((m) => ({ role: m.role, content: m.text }));
      answer = await streamAnswer({ question, sources: hits, history, onText: (d) => send("delta", d), signal: abort.signal, key: req.anthropicKey });
    } else {
      answer = await extractiveAnswer(qv, hits, 4, question);
      // Stream the extractive answer word by word so both modes feel the same.
      for (const part of answer.split(/(\s+)/)) {
        if (abort.signal.aborted) break;
        send("delta", part);
        await new Promise((r) => setTimeout(r, 12));
      }
    }
    await Message.insertMany([
      { notebook: notebookId, role: "user", text: question },
      { notebook: notebookId, role: "assistant", text: answer, sources: hits, mode },
    ]);
    send("done", { mode });
  } catch (error) {
    if (!abort.signal.aborted) send("error", { message: error.message });
  } finally {
    res.end();
  }
});

/* ---------- flashcards ---------- */

router.get("/notebooks/:id/cards", async (req, res) => {
  if (!(await ownNotebook(req, req.params.id, "_id"))) return res.status(404).json({ error: "Notebook not found." });
  const dueOnly = req.query.due === "1";
  const filter = { notebook: req.params.id, ...(dueOnly ? { due: { $lte: new Date() } } : {}) };
  const cards = await Card.find(filter).sort({ due: 1 }).limit(dueOnly ? 30 : 500).populate("document", "title").lean();
  res.json(cards);
});

router.post("/cards/:cardId/review", async (req, res) => {
  const grade = Number(req.body?.grade);
  if (![0, 3, 4, 5].includes(grade)) return res.status(400).json({ error: "grade must be 0, 3, 4 or 5" });
  const card = await Card.findById(req.params.cardId);
  if (!card || !(await ownNotebook(req, card.notebook, "_id"))) return res.status(404).json({ error: "Card not found." });
  Object.assign(card, review(card, grade));
  await card.save();
  res.json(card);
});

export default router;
