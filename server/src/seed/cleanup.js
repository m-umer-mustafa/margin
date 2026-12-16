import { Card, Chunk, Doc, Message, Notebook } from "../models/index.js";

/**
 * Removes notebooks left from before every browser had its own shelf: they have no owner, so
 * nobody can open them. The sample templates have no owner either and are kept. Safe to run on every start.
 */
export async function removeOwnerlessNotebooks() {
  const notebooks = await Notebook.find({ owner: null, template: null }).select("_id").lean();
  if (!notebooks.length) return;
  const ids = notebooks.map((n) => n._id);
  const filter = { notebook: { $in: ids } };
  const [docs, chunks, cards, messages] = await Promise.all([Doc.deleteMany(filter), Chunk.deleteMany(filter), Card.deleteMany(filter), Message.deleteMany(filter)]);
  await Notebook.deleteMany({ _id: { $in: ids } });
  console.log(
    `[cleanup] removed ${ids.length} ownerless notebooks, ${docs.deletedCount} documents, ${chunks.deletedCount} chunks, ${cards.deletedCount} cards, ${messages.deletedCount} messages`,
  );
}
