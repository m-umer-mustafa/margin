import Anthropic from "@anthropic-ai/sdk";
import { claudeClient } from "./userKey.js";

// Claude is optional: with an Anthropic API key (the visitor's own, or
// ANTHROPIC_API_KEY on the server), answers are written by Claude from the
// retrieved passages. Without one, Margin falls back to an extractive answer
// built from the same passages, so retrieval and citations still work.
const MODEL = "claude-opus-5-5";

const ANSWER_SYSTEM = `You are Margin, a study assistant. Answer the student's question using ONLY the numbered source passages from their own notes.
Cite every claim with the passage number in square brackets, like [1] or [2][3].
If the passages do not contain the answer, say so plainly and suggest what to look up.
Keep answers clear and compact: a short paragraph, or a few bullet points for lists or steps. No emojis.`;

function formatSources(sources) {
  return sources.map((s, i) => `[${i + 1}] (${s.docTitle}, page ${s.page})\n${s.text}`).join("\n\n");
}

/**
 * Streams an answer token by token. `onText` receives each text delta.
 * Returns the full answer text.
 */
export async function streamAnswer({ question, sources, history = [], onText, signal, key }) {
  const client = claudeClient(key);
  if (!client) throw new Error("Claude is not available.");
  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: ANSWER_SYSTEM,
      messages: [
        ...history,
        {
          role: "user",
          content: `Source passages from my notes:\n\n${formatSources(sources)}\n\nQuestion: ${question}`,
        },
      ],
    },
    { signal },
  );
  stream.on("text", (delta) => onText(delta));
  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") throw new Error("The model declined to answer this question.");
  return final.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/** Asks Claude for flashcards as strict JSON. Returns [] on any failure. */
export async function generateCards(docTitle, pages, { count = 12, key } = {}) {
  const client = claudeClient(key);
  if (!client) return [];
  const text = pages.map((p) => `--- page ${p.page} ---\n${p.text}`).join("\n").slice(0, 60000);
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              cards: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    front: { type: "string" },
                    back: { type: "string" },
                    page: { type: "integer" },
                  },
                  required: ["front", "back", "page"],
                  additionalProperties: false,
                },
              },
            },
            required: ["cards"],
            additionalProperties: false,
          },
        },
      },
      system:
        "You write exam-quality flashcards from a student's notes. Each card tests one idea. Fronts are questions; backs are answers of at most 40 words. Use only facts present in the notes.",
      messages: [{ role: "user", content: `Write ${count} flashcards for "${docTitle}".\n\n${text}` }],
    });
    if (response.stop_reason === "refusal") return [];
    const raw = response.content.find((b) => b.type === "text")?.text ?? "{}";
    return JSON.parse(raw).cards ?? [];
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.warn(`[claude] API error ${error.status}`);
    else console.warn("[claude] card generation failed:", error.message);
    return [];
  }
}
