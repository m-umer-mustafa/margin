// Runs in a worker thread: pdf.js text extraction is synchronous JavaScript, and on a small
// instance a long PDF would otherwise block every other request for most of a minute.
import { parentPort, workerData } from "node:worker_threads";
import { extractText, getDocumentProxy } from "unpdf";

const pdf = await getDocumentProxy(new Uint8Array(workerData));
const { text } = await extractText(pdf, { mergePages: false });
parentPort.postMessage(text);
