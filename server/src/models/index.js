import mongoose from "mongoose";

const { Schema, model } = mongoose;

const notebookSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 80 },
    subject: { type: String, maxlength: 40, default: "" },
    color: { type: String, default: "#f4c542" },
    // The browser (x-device-id) whose shelf this is. Templates have no owner.
    owner: { type: String, index: true },
    // Set on the sample notebooks every new browser gets a copy of ("os", "ml").
    template: { type: String, default: null },
  },
  { timestamps: true },
);

const documentSchema = new Schema(
  {
    notebook: { type: Schema.Types.ObjectId, ref: "Notebook", index: true, required: true },
    title: { type: String, required: true },
    pageCount: Number,
    wordCount: Number,
    chunkCount: Number,
    status: { type: String, enum: ["processing", "ready", "failed"], default: "processing" },
    // While processing: queued -> embedding -> ideas -> cards, with progress 0-100.
    stage: { type: String, default: "queued" },
    progress: { type: Number, default: 0 },
    keyIdeas: [{ text: String, page: Number }],
    error: String,
  },
  { timestamps: true },
);

const chunkSchema = new Schema({
  notebook: { type: Schema.Types.ObjectId, ref: "Notebook", index: true },
  document: { type: Schema.Types.ObjectId, ref: "Document", index: true },
  page: Number,
  text: String,
  // 384-d MiniLM vector. On MongoDB Atlas this field can also back a $vectorSearch index.
  embedding: { type: [Number], select: false },
});

const cardSchema = new Schema(
  {
    notebook: { type: Schema.Types.ObjectId, ref: "Notebook", index: true },
    document: { type: Schema.Types.ObjectId, ref: "Document" },
    front: String,
    back: String,
    page: Number,
    source: { type: String, enum: ["claude", "extractive", "manual"], default: "extractive" },
    ease: { type: Number, default: 2.5 },
    interval: { type: Number, default: 0 },
    reps: { type: Number, default: 0 },
    lapses: { type: Number, default: 0 },
    due: { type: Date, default: () => new Date(), index: true },
  },
  { timestamps: true },
);

const messageSchema = new Schema(
  {
    notebook: { type: Schema.Types.ObjectId, ref: "Notebook", index: true },
    role: { type: String, enum: ["user", "assistant"] },
    text: String,
    sources: [{ docTitle: String, page: Number, text: String, document: Schema.Types.ObjectId }],
    mode: String,
  },
  { timestamps: true },
);

// One row per browser, so samples are copied once and never come back after removal.
const deviceSchema = new Schema({ _id: String, createdAt: Date, lastSeen: Date });

export const Notebook = model("Notebook", notebookSchema);
export const Device = model("Device", deviceSchema);
export const Doc = model("Document", documentSchema);
export const Chunk = model("Chunk", chunkSchema);
export const Card = model("Card", cardSchema);
export const Message = model("Message", messageSchema);
