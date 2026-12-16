import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import { connectDb } from "./db.js";
import api from "./routes/api.js";
import { warmUp } from "./ai/embeddings.js";
import { ensureTemplates } from "./seed/seed.js";
import { removeOwnerlessNotebooks } from "./seed/cleanup.js";
import { failInterrupted } from "./lib/ingest.js";

const PORT = Number(process.env.PORT || 4000);

await connectDb();
await failInterrupted();
await warmUp();
await ensureTemplates();
await removeOwnerlessNotebooks();

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "2mb" }));
app.use("/api", api);

const dist = path.resolve("../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 500;
  res.status(status).json({ error: status === 413 ? "That file is over 15 MB." : "Something went wrong." });
});

app.listen(PORT, () =>
  console.log(`[server] listening on http://localhost:${PORT} (rss ${Math.round(process.memoryUsage().rss / 1048576)} MB)`),
);
