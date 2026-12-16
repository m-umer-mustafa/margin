import { Card, Chunk, Device, Doc, Notebook } from "../models/index.js";

/**
 * Every browser keeps a private random id (localStorage) and sends it as x-device-id.
 * Notebooks belong to that id, so each visitor sees only their own shelf. There are no
 * accounts: clearing site data or switching browsers starts a fresh shelf.
 */
const DEVICE_ID = /^[A-Za-z0-9_-]{20,64}$/;

export function requireDevice(req, res, next) {
  const id = req.get("x-device-id");
  if (!id || !DEVICE_ID.test(id)) {
    return res.status(401).json({ error: "This browser has no Margin id yet. Reload the page." });
  }
  req.deviceId = id;
  next();
}

/** The notebook, if it exists and belongs to this browser. */
export const ownNotebook = (req, id, projection) => Notebook.findOne({ _id: id, owner: req.deviceId }, projection);

/**
 * The first time a browser asks for its shelf, it gets its own copy of every sample
 * notebook (documents, search index and flashcards). Its flashcard progress, chats and
 * uploads then stay private to it, and removing a sample does not bring it back.
 */
export async function ensureSamples(deviceId) {
  const before = await Device.findOneAndUpdate(
    { _id: deviceId },
    { $set: { lastSeen: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, returnDocument: "before" },
  ).lean();
  if (before) return; // seen before: never re-add samples it removed
  const templates = await Notebook.find({ template: { $ne: null } }).sort({ createdAt: 1 }).lean();
  // Oldest first, then reverse the clone order so the shelf (newest first) keeps the template order.
  for (const t of templates.reverse()) await cloneNotebook(t, deviceId);
}

async function cloneNotebook(template, owner) {
  const nb = await Notebook.create({ title: template.title, subject: template.subject, color: template.color, owner });
  const docs = await Doc.find({ notebook: template._id }).lean();
  const docIds = new Map();
  for (const d of docs) {
    const { _id, notebook: _n, createdAt: _c, updatedAt: _u, ...rest } = d;
    const copy = await Doc.create({ ...rest, notebook: nb._id });
    docIds.set(String(_id), copy._id);
  }
  const chunks = await Chunk.find({ notebook: template._id }).select("+embedding").lean();
  if (chunks.length) {
    await Chunk.insertMany(
      chunks.map(({ _id, ...c }) => ({ ...c, notebook: nb._id, document: docIds.get(String(c.document)) })),
    );
  }
  const cards = await Card.find({ notebook: template._id }).lean();
  if (cards.length) {
    // Fresh review state: every card is new and due now.
    await Card.insertMany(
      cards.map((c) => ({
        notebook: nb._id,
        document: docIds.get(String(c.document)),
        front: c.front,
        back: c.back,
        page: c.page,
        source: c.source,
      })),
    );
  }
  return nb;
}
