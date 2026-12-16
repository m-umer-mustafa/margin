import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Doc, Notebook } from "../models/index.js";
import { ingestDocument, readPages } from "../lib/ingest.js";

const here = path.dirname(fileURLToPath(import.meta.url));

// The sample notebooks. Each is a template with no owner: every new browser gets its own copy.
const TEMPLATES = [
  {
    template: "os",
    title: "Operating Systems",
    subject: "CS 2006",
    color: "#f4c542",
    files: [
      ["os-lecture-4.md", "Lecture 4: Processes, Threads and Scheduling"],
      ["os-lecture-5.md", "Lecture 5: Memory Management"],
    ],
  },
  { template: "ml", title: "Machine Learning", subject: "AI 3001", color: "#7cc6a4", files: [] },
];

/** Builds any missing sample template, indexing its lecture notes once. */
export async function ensureTemplates() {
  if (process.env.SEED === "false") return;
  for (const { files, ...t } of TEMPLATES) {
    if (await Notebook.exists({ template: t.template })) continue;
    const nb = await Notebook.create(t);
    for (const [file, title] of files) {
      const buffer = fs.readFileSync(path.join(here, file));
      const pages = await readPages({ originalname: file, mimetype: "text/plain", buffer });
      const doc = await Doc.create({ notebook: nb._id, title, pageCount: pages.length });
      await ingestDocument(doc, pages);
    }
    console.log(`[seed] sample template "${t.title}" ready`);
  }
}
