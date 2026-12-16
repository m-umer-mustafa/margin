import { AI_KEY_HEADER, getAiKey } from "./aiKey";
import { DEVICE_HEADER, getDeviceId } from "./device";
export type Notebook = {
  _id: string;
  title: string;
  subject: string;
  color: string;
  documents?: number;
  pages?: number;
  due?: number;
  updatedAt: string;
};

export type Doc = {
  _id: string;
  title: string;
  pageCount?: number;
  wordCount?: number;
  chunkCount?: number;
  status: "processing" | "ready" | "failed";
  stage?: "queued" | "embedding" | "ideas" | "cards" | "done";
  progress?: number;
  keyIdeas: { text: string; page: number }[];
  error?: string;
  createdAt: string;
};

export type NotebookDetail = Notebook & { documents: Doc[]; totalCards: number; dueCards: number; suggestions: string[]; claude: boolean };

export type Source = { document: string; docTitle: string; page: number; text: string; similarity: number };

export type Message = { _id?: string; role: "user" | "assistant"; text: string; sources?: Source[]; mode?: string; pending?: boolean };

export type Card = {
  _id: string;
  front: string;
  back: string;
  page: number;
  source: string;
  interval: number;
  reps: number;
  ease: number;
  due: string;
  document?: { _id: string; title: string };
};

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  notebooks: () => fetch("/api/notebooks").then((r) => json<Notebook[]>(r)),
  createNotebook: (data: { title: string; subject?: string; color?: string }) =>
    fetch("/api/notebooks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).then((r) =>
      json<Notebook>(r),
    ),
  notebook: (id: string) => fetch(`/api/notebooks/${id}`).then((r) => json<NotebookDetail>(r)),
  deleteNotebook: (id: string) => fetch(`/api/notebooks/${id}`, { method: "DELETE" }).then((r) => json<void>(r)),
  /** XHR instead of fetch so the UI can show upload progress (fetch has no upload events). */
  upload: (id: string, file: File, onProgress?: (fraction: number) => void) =>
    new Promise<Doc>((resolve, reject) => {
      const fd = new FormData();
      fd.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/notebooks/${id}/documents`);
      xhr.setRequestHeader(DEVICE_HEADER, getDeviceId());
      const key = getAiKey();
      if (key) xhr.setRequestHeader(AI_KEY_HEADER, key);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let body: { error?: string } & Partial<Doc> = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* non-JSON error page */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as Doc);
        else reject(new Error(body.error ?? (xhr.status === 502 ? "The server restarted. Try again in a minute." : `Upload failed (${xhr.status})`)));
      };
      xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
      xhr.send(fd);
    }),
  paste: (id: string, title: string, text: string) =>
    fetch(`/api/notebooks/${id}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, text }),
    }).then((r) => json<Doc>(r)),
  deleteDoc: (id: string) => fetch(`/api/documents/${id}`, { method: "DELETE" }).then((r) => json<void>(r)),
  messages: (id: string) => fetch(`/api/notebooks/${id}/messages`).then((r) => json<Message[]>(r)),
  cards: (id: string, dueOnly: boolean) => fetch(`/api/notebooks/${id}/cards${dueOnly ? "?due=1" : ""}`).then((r) => json<Card[]>(r)),
  review: (cardId: string, grade: number) =>
    fetch(`/api/cards/${cardId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grade }),
    }).then((r) => json<Card>(r)),
};

/**
 * POSTs a question and reads the Server-Sent Events stream with fetch, since
 * EventSource cannot send a request body.
 */
export async function ask(
  notebookId: string,
  question: string,
  handlers: { onSources: (s: Source[]) => void; onDelta: (t: string) => void; onDone: (mode: string) => void; onError: (m: string) => void },
  signal?: AbortSignal,
) {
  const res = await fetch(`/api/notebooks/${notebookId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });
  if (!res.body) return handlers.onError("No response stream.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let idx;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event: (.*)$/m.exec(raw)?.[1];
      const data = JSON.parse(/^data: (.*)$/m.exec(raw)?.[1] ?? "null");
      if (event === "sources") handlers.onSources(data);
      else if (event === "delta") handlers.onDelta(data);
      else if (event === "done") handlers.onDone(data.mode);
      else if (event === "error") handlers.onError(data.message);
    }
  }
}

export function intervalLabel(days: number) {
  if (days <= 0) return "1 min";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
