import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import Brand from "../components/Brand";
import AiKeyMenu from "../components/AiKeyMenu";
import AnswerText from "../components/AnswerText";
import SourceList from "../components/SourceList";
import Flashcards from "../components/Flashcards";
import { IndexingStatus, ReadyFlash } from "../components/IndexingStatus";
import { api, ask, type Message, type NotebookDetail, type Source } from "../lib/api";

type Tab = "ask" | "cards" | "ideas";

type PendingUpload = { key: string; name: string; stage: "uploading" | "reading"; progress: number };

function InkDrop() {
  return (
    <span className="relative inline-flex h-3 w-3">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ink/40" />
      <span className="relative inline-flex h-3 w-3 rounded-full bg-ink" />
    </span>
  );
}

export default function NotebookPage() {
  const { id = "" } = useParams();
  const [nb, setNb] = useState<NotebookDetail | null>(null);
  const [tab, setTab] = useState<Tab>("ask");
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [activeCite, setActiveCite] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  // Files go up one at a time; show the one on the wire (or just sent) in the drop zone.
  const sending = pending.find((p) => p.stage === "reading") ?? pending.find((p) => p.progress > 0) ?? pending[pending.length - 1];
  const [justReady, setJustReady] = useState<Set<string>>(new Set());
  const prevStatus = useRef<Map<string, string>>(new Map());
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api.notebook(id).then(setNb), [id]);

  // Remember which documents just went from processing to ready, for a one-off highlight.
  useEffect(() => {
    if (!nb) return;
    const fresh = nb.documents.filter((d) => d.status === "ready" && prevStatus.current.get(d._id) === "processing").map((d) => d._id);
    prevStatus.current = new Map(nb.documents.map((d) => [d._id, d.status]));
    if (!fresh.length) return;
    setJustReady((s) => new Set([...s, ...fresh]));
    const t = setTimeout(() => setJustReady((s) => new Set([...s].filter((x) => !fresh.includes(x)))), 1600);
    return () => clearTimeout(t);
  }, [nb]);

  useEffect(() => {
    load();
    api.messages(id).then((m) => {
      setMessages(m);
      const lastSources = [...m].reverse().find((x) => x.sources?.length)?.sources;
      if (lastSources) setSources(lastSources);
    });
  }, [id, load]);

  // Poll while any document is still being indexed.
  useEffect(() => {
    if (!nb?.documents.some((d) => d.status === "processing")) return;
    // One request at a time: the next poll is scheduled only after this one answers (nb changes
    // and the effect re-runs), so a busy server never gets a pile of overlapping requests.
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = () =>
      load().catch(() => {
        if (alive) t = setTimeout(tick, 4000);
      });
    t = setTimeout(tick, 1500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nb, load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function submit(e?: FormEvent, preset?: string) {
    e?.preventDefault();
    const q = (preset ?? question).trim();
    if (!q || busy) return;
    setQuestion("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", text: q }, { role: "assistant", text: "", pending: true }]);
    const patchLast = (fn: (m: Message) => Message) => setMessages((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);
    await ask(id, q, {
      onSources: (s) => {
        setSources(s);
        patchLast((m) => ({ ...m, sources: s }));
      },
      onDelta: (t) => patchLast((m) => ({ ...m, text: m.text + t })),
      onDone: (mode) => patchLast((m) => ({ ...m, pending: false, mode })),
      onError: (msg) => patchLast((m) => ({ ...m, pending: false, text: `Something went wrong: ${msg}` })),
    }).catch((err) => patchLast((m) => ({ ...m, pending: false, text: `Something went wrong: ${err.message}` })));
    setBusy(false);
  }

  async function uploadFiles(files: FileList | File[] | null) {
    if (!files?.length) return;
    setUploadError(null);
    const list = Array.from(files).map((f, i) => ({ file: f, key: `${Date.now()}-${i}` }));
    setPending((p) => [...list.map(({ file, key }) => ({ key, name: file.name.replace(/\.(pdf|txt|md)$/i, "").replace(/_+/g, " "), stage: "uploading" as const, progress: 0 })), ...p]);
    const patch = (key: string, upd: Partial<PendingUpload>) => setPending((p) => p.map((x) => (x.key === key ? { ...x, ...upd } : x)));
    for (const { file, key } of list) {
      try {
        // Bytes on the wire are the first part; once sent, the server reads the pages before replying.
        await api.upload(id, file, (f) => patch(key, f >= 1 ? { stage: "reading" } : { progress: f * 100 }));
        await load();
      } catch (err) {
        setUploadError(`${file.name}: ${(err as Error).message}`);
      }
      setPending((p) => p.filter((x) => x.key !== key));
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    uploadFiles(e.dataTransfer.files);
  };

  if (!nb) return <div className="grid min-h-screen place-items-center font-serif text-xl text-ink-soft">Opening notebook...</div>;
  const ready = nb.documents.filter((d) => d.status === "ready");

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between gap-4 border-b border-ink/10 px-4 py-4 sm:px-6">
        <Brand />
        <AiKeyMenu />
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
        {/* Left rail: documents */}
        <aside
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className="border-r border-ink/10 bg-paper-2/60 p-5 lg:min-h-[calc(100vh-65px)]"
        >
          <div className="mb-5 flex items-center gap-3">
            <span className="h-10 w-3 shrink-0 rounded-sm" style={{ background: nb.color }} />
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">{nb.subject || "Notebook"}</p>
              <h1 className="font-serif text-2xl leading-tight [overflow-wrap:anywhere]">{nb.title}</h1>
            </div>
          </div>

          <button
            onClick={() => fileRef.current?.click()}
            className={`relative mb-5 w-full overflow-hidden rounded-lg border-2 border-dashed px-4 py-5 text-center transition ${
              dragging ? "scale-[1.02] border-ink bg-marker/40" : sending ? "border-ink/50" : "border-ink/25 hover:border-ink/50"
            }`}
          >
            {sending && (
              <motion.span
                aria-hidden
                className="absolute inset-y-0 left-0 bg-marker/45"
                initial={{ width: 0 }}
                animate={{ width: sending.stage === "uploading" ? `${sending.progress}%` : "100%" }}
                transition={{ type: "spring", stiffness: 90, damping: 20 }}
              />
            )}
            <motion.svg
              viewBox="0 0 24 24"
              className="relative mx-auto mb-1 h-7 w-7 text-ink/70"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              animate={dragging ? { y: [0, -5, 0] } : pending.length ? { y: [0, -3, 0] } : { y: 0 }}
              transition={dragging || pending.length ? { duration: 0.9, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
              aria-hidden
            >
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5M12 17v-6m-2.5 2.5L12 11l2.5 2.5" />
            </motion.svg>
            {sending ? (
              <>
                <span className="relative block font-serif text-lg">
                  {sending.stage === "uploading" ? `Sending ${Math.round(sending.progress)}%` : "Received, opening it..."}
                </span>
                <span className="relative block truncate font-mono text-[11px] text-ink-soft" title={sending.name}>
                  {sending.name}
                  {pending.length > 1 && ` + ${pending.length - 1} more`}
                </span>
              </>
            ) : (
              <>
                <span className="relative block font-serif text-lg">{dragging ? "Let go to add it" : "Drop PDFs here"}</span>
                <span className="relative font-mono text-[11px] uppercase tracking-wider text-ink-soft">or click to browse · pdf, txt, md</span>
              </>
            )}
          </button>
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md" multiple hidden onChange={(e) => {
              // Copy the list, then clear the input so choosing the same file again still fires.
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              uploadFiles(files);
            }}
          />
          {uploadError && <p className="mb-3 text-sm text-margin">{uploadError}</p>}

          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">Documents</p>
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {pending.map((u) => (
                <motion.li
                  key={u.key}
                  layout
                  initial={{ opacity: 0, y: -10, rotate: -1.5 }}
                  animate={{ opacity: 1, y: 0, rotate: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 380, damping: 28 }}
                  className="rounded-md bg-white/80 p-3 shadow-sm"
                >
                  <p className="line-clamp-2 font-serif leading-snug [overflow-wrap:anywhere]" title={u.name}>
                    {u.name}
                  </p>
                  <IndexingStatus stage={u.stage} progress={u.progress} />
                </motion.li>
              ))}
              {nb.documents.map((d) => (
                <motion.li
                  key={d._id}
                  layout
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="group relative overflow-hidden rounded-md bg-white/80 p-3 shadow-sm"
                >
                  {justReady.has(d._id) && <ReadyFlash />}
                  <div className="relative flex items-start justify-between gap-2">
                    <p className="line-clamp-2 min-w-0 font-serif leading-snug [overflow-wrap:anywhere]" title={d.title}>
                      {d.title}
                    </p>
                    <button
                      onClick={() => api.deleteDoc(d._id).then(load)}
                      className="shrink-0 font-mono text-xs text-ink-soft opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 hover:text-margin"
                      aria-label={`Remove ${d.title}`}
                    >
                      remove
                    </button>
                  </div>
                  {d.status === "processing" ? (
                    <IndexingStatus stage={d.stage ?? "queued"} progress={d.progress} />
                  ) : (
                    <p className="relative mt-1 font-mono text-[11px] text-ink-soft">
                      {d.status === "ready" && `${d.pageCount} pages · ${d.chunkCount} passages`}
                      {d.status === "failed" && <span className="text-margin">{d.error}</span>}
                    </p>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </aside>

        {/* Main */}
        <main className="min-w-0">
          <nav className="flex gap-5 overflow-x-auto whitespace-nowrap border-b border-ink/10 px-4 sm:gap-6 sm:px-8">
            {(
              [
                ["ask", "Ask"],
                ["cards", `Flashcards${nb.dueCards ? ` · ${nb.dueCards} due` : ""}`],
                ["ideas", "Key ideas"],
              ] as [Tab, string][]
            ).map(([t, label]) => (
              <button key={t} onClick={() => setTab(t)} className="relative rounded py-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ink/40">
                <span className={tab === t ? "text-ink" : "text-ink-soft hover:text-ink"}>{label}</span>
                {tab === t && <motion.span layoutId="tab" className="absolute inset-x-0 -bottom-px h-0.5 bg-ink" />}
              </button>
            ))}
          </nav>

          <AnimatePresence mode="wait">
            {tab === "ask" && (
              <motion.div key="ask" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_22rem]">
                <section className="ruled flex min-h-[calc(100vh-122px)] min-w-0 flex-col pl-14 pr-4 sm:pl-16 sm:pr-8">
                  <div className="flex-1 space-y-8 py-8">
                    {messages.length === 0 && (
                      <div className="pt-6">
                        <h2 className="font-serif text-4xl">What do you want to understand?</h2>
                        <p className="mt-2 font-serif text-lg italic text-ink-soft">
                          {ready.length
                            ? `Searching ${ready.length} document${ready.length > 1 ? "s" : ""}. Try one of these:`
                            : "Upload a PDF on the left to get started."}
                        </p>
                        <div className="mt-5 flex flex-col items-start gap-2">
                          {ready.length > 0 &&
                            nb.suggestions.map((s) => (
                              <button key={s} onClick={() => submit(undefined, s)} className="marker rounded px-1 text-left font-serif text-lg">
                                {s}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                    {messages.map((m, i) =>
                      m.role === "user" ? (
                        <motion.p
                          key={i}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="font-serif text-2xl font-semibold leading-snug"
                        >
                          {m.text}
                        </motion.p>
                      ) : (
                        <motion.div key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-3xl">
                          {m.text ? (
                            <AnswerText
                              text={m.text}
                              active={activeCite}
                              onCite={(n) => {
                                if (m.sources) setSources(m.sources);
                                setActiveCite(n);
                              }}
                              streaming={m.pending}
                            />
                          ) : (
                            <p className="flex items-center gap-3 font-serif italic text-ink-soft">
                              <InkDrop /> Searching your notes...
                            </p>
                          )}
                        </motion.div>
                      ),
                    )}
                    <div ref={endRef} />
                  </div>
                  <form onSubmit={submit} className="sticky bottom-0 -ml-14 -mr-4 border-t border-ink/10 bg-paper/95 py-3 pl-14 pr-4 backdrop-blur sm:-ml-16 sm:-mr-8 sm:py-4 sm:pl-16 sm:pr-8">
                    <div className="flex items-center gap-2 rounded-full border border-ink/20 bg-white py-1.5 pl-4 pr-1.5 shadow-sm focus-within:border-ink sm:gap-3 sm:py-2 sm:pl-5 sm:pr-2">
                      <input
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Ask anything about your notes..."
                        className="w-full min-w-0 flex-1 bg-transparent py-2 font-serif text-base outline-none sm:text-lg"
                        disabled={!ready.length}
                      />
                      <button disabled={busy || !question.trim()} className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper transition active:scale-[0.97] disabled:opacity-30">
                        Ask
                      </button>
                    </div>
                  </form>
                </section>
                <aside className="min-w-0 border-t border-ink/10 bg-paper p-5 sm:p-6 xl:border-l xl:border-t-0">
                  <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">Sources</p>
                  <SourceList
                    sources={sources}
                    active={activeCite}
                    onHover={setActiveCite}
                    answer={[...messages].reverse().find((m) => m.role === "assistant" && m.sources === sources)?.text}
                  />
                </aside>
              </motion.div>
            )}

            {tab === "cards" && (
              <motion.div key="cards" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="p-4 sm:p-8">
                <Flashcards notebookId={id} onReviewed={load} />
              </motion.div>
            )}

            {tab === "ideas" && (
              <motion.div key="ideas" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-4xl space-y-10 p-4 sm:p-8">
                {ready.map((d) => (
                  <section key={d._id}>
                    <h3 className="mb-1 font-serif text-2xl">{d.title}</h3>
                    <p className="mb-4 font-mono text-[11px] uppercase tracking-wider text-ink-soft">
                      {d.wordCount?.toLocaleString()} words · the most representative sentences, picked with embeddings
                    </p>
                    <ol className="space-y-3">
                      {d.keyIdeas.map((k, i) => (
                        <motion.li
                          key={i}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.08 }}
                          className="grid grid-cols-[2rem_minmax(0,1fr)_3rem] gap-3 font-serif text-lg leading-7"
                        >
                          <span className="font-mono text-sm text-margin">{String(i + 1).padStart(2, "0")}</span>
                          <span className="marker">{k.text}</span>
                          <span className="text-right font-mono text-xs text-ink-soft">p.{k.page}</span>
                        </motion.li>
                      ))}
                    </ol>
                  </section>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
