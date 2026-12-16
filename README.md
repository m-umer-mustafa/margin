# Margin

**Live demo:** https://margin-vs4t.onrender.com. Hosted on Render's free tier, so the first request after a quiet spell can take up to a minute while the server wakes up.

**An AI study notebook. Upload your lecture PDFs, ask questions, and get answers cited to the page. Then review with spaced-repetition flashcards built from the same notes.**

![Ask your notes](docs/screenshots/02-ask.png)

## What it does

- **Ask your notes.** Questions are answered only from the documents in the notebook. Every claim carries a citation chip; hover it and the exact sentences it came from light up in the source panel.
- **Hybrid retrieval (RAG).** Passages are found with sentence embeddings *and* BM25 keyword scoring, merged with Reciprocal Rank Fusion. Embeddings catch paraphrases ("starving" vs "starvation"), BM25 catches exact terms like "TLB".
- **Streaming answers.** Responses stream token by token over Server-Sent Events.
- **Two answer engines.** With an Anthropic API key, Claude writes the answer from the retrieved passages and must cite them. Without a key, Margin builds an extractive answer from the best-matching sentences, so the app is fully usable offline.
- **Flashcards with SM-2.** Each document becomes a deck (written by Claude, or built without a key from definition sentences, or fill-in-the-blank cards from its key sentences). Reviews use the SM-2 algorithm behind Anki: "Again / Hard / Good / Easy" with live interval previews, keyboard shortcuts and a 3D flip.
- **Key ideas.** The most representative sentences of each document, chosen by distance to the document's embedding centroid with a diversity filter (maximal marginal relevance).
- **Real PDF pipeline.** PDFs are parsed page by page with `unpdf` in a worker thread, so citations point at real page numbers and the server keeps answering while a long file is read. Text and Markdown files work too. Indexing shows its stage and progress as it goes.
- **A private shelf per browser, no sign-up.** Each browser gets a random id (kept in `localStorage`, sent as `x-device-id`), and every notebook, document, flashcard and chat is scoped to it on the server. A new browser starts with its own copy of the sample Operating Systems and Machine Learning notebooks, so its flashcard progress and questions stay private too.

## Screenshots

| Your shelf | Flashcard review |
| --- | --- |
| ![Shelf](docs/screenshots/01-shelf.png) | ![Flashcard](docs/screenshots/04-flashcard-back.png) |
| **Key ideas** | **Answer from an uploaded PDF** |
| ![Key ideas](docs/screenshots/05-key-ideas.png) | ![PDF answer](docs/screenshots/07-pdf-answer.png) |

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Motion, React Router |
| Backend | Node.js, Express 5, Multer uploads, Zod validation, Server-Sent Events |
| Database | MongoDB with Mongoose (notebooks, documents, chunks with vectors, cards, chat history) |
| AI | Transformers.js (`all-MiniLM-L6-v2` embeddings, runs locally), Claude API with streaming and structured JSON output (optional) |
| Retrieval | Cosine similarity + Okapi BM25, fused with Reciprocal Rank Fusion |
| Quality | Node test runner, GitHub Actions CI, Docker |

## How a question is answered

```
question
  -> embed with MiniLM (384-d)
  -> score every chunk in the notebook: cosine similarity  ┐
  -> score every chunk in the notebook: BM25               ├─> Reciprocal Rank Fusion -> top 5 passages
                                                           ┘
  -> SSE "sources" event (the UI shows the passages immediately)
  -> Claude streams an answer that cites [1]..[5]      (with ANTHROPIC_API_KEY)
     or extractive answer from the best sentences      (without a key)
  -> SSE "delta" events -> "done"
```

Indexing a document: `parse PDF pages -> sentence-aware chunks (~110 words, 25-word overlap) -> embed -> store in MongoDB -> key ideas -> flashcards`. It runs in the background and the UI polls the document's status.

## Claude with your own key

Anyone using the app can turn on the Claude features without a server key: open the **Claude** control in the header, paste an Anthropic API key, and the app checks it with a free API call before saving it. With a key, Claude will write cited answers and flashcards from your notes.

- The key is kept in the browser (localStorage) until you remove it.
- The browser sends it only to this app's own `/api` routes in an `x-anthropic-key` header. The server uses it for that request only and never stores or logs it.
- Usage is billed to the key owner's Anthropic account. If `ANTHROPIC_API_KEY` is set on the server, Claude is on for everyone.

## Deploy

`render.yaml` describes one free Render web service that runs the API and serves the built React app. In Render choose **New > Blueprint**, pick this repository and paste a MongoDB Atlas connection string for `MONGODB_URI`. The app uses its own database (`margin` by default, or `MONGODB_DB`), so several apps can share one cluster.
## Running locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no `MONGODB_URI`, the server starts an in-memory MongoDB and builds the sample "Operating Systems" (two indexed lectures) and "Machine Learning" notebooks. Each new browser gets its own copy, so there is something to ask straight away.

| Variable (`server/.env`) | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. Empty means in-memory. |
| `ANTHROPIC_API_KEY` | Enables Claude-written answers and flashcards. |
| `SEED` | Set to `false` to skip the sample notebooks. |

Production: `npm run build && npm start` serves everything from Express on port 4000, or use the included `Dockerfile`.

## Tests

```bash
npm test
```

Covers sentence splitting, chunk sizing and page tracking, BM25 ranking, the SM-2 schedule (intervals, lapses, ease floor) and flashcard extraction.

## Author

Built by **Muhammad Omer Mustafa**. [GitHub](https://github.com/m-umer-mustafa) · [Portfolio](https://portfolio-zeta-olive-be5w7e5bhg.vercel.app/)
