import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Doc, Notebook } from "../models/index.js";
import { ingestDocument, readPages } from "../lib/ingest.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Creates a sample "Operating Systems" notebook on an empty database so the app is explorable immediately. */
export async function seedIfEmpty() {
  if (process.env.SEED === "false" || (await Notebook.countDocuments()) > 0) return;
  const nb = await Notebook.create({ title: "Operating Systems", subject: "CS 2006", color: "#f4c542" });
  await Notebook.create({ title: "Machine Learning", subject: "AI 3001", color: "#7cc6a4" });
  for (const [file, title] of [
    ["os-lecture-4.md", "Lecture 4: Processes, Threads and Scheduling"],
    ["os-lecture-5.md", "Lecture 5: Memory Management"],
  ]) {
    const buffer = fs.readFileSync(path.join(here, file));
    const pages = await readPages({ originalname: file, mimetype: "text/plain", buffer });
    const doc = await Doc.create({ notebook: nb._id, title, pageCount: pages.length });
    await ingestDocument(doc, pages);
  }
  console.log("[seed] sample notebooks created");
}
