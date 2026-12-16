import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import Brand from "../components/Brand";
import AiKeyMenu from "../components/AiKeyMenu";
import { api, type Notebook } from "../lib/api";

const COVERS = ["#f4c542", "#7cc6a4", "#e88a6a", "#8fb3e8", "#c49be0", "#2f3b52"];

function Cover({ nb, index }: { nb: Notebook; index: number }) {
  const dark = nb.color === "#2f3b52";
  return (
    <motion.div
      initial={{ opacity: 0, y: 30, rotate: -2 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ delay: index * 0.06, type: "spring", stiffness: 160, damping: 18 }}
      whileHover={{ y: -10, rotate: index % 2 ? 1.5 : -1.5 }}
    >
      <Link
        to={`/n/${nb._id}`}
        className="paper-shadow relative block aspect-[3/4] overflow-hidden rounded-r-xl rounded-l-sm p-5"
        style={{ background: nb.color, color: dark ? "#f7f2e8" : "#1d2433" }}
      >
        <span className="absolute inset-y-0 left-0 w-3 bg-black/15" />
        <span className="absolute inset-y-0 left-3 w-px bg-white/30" />
        <div className="ml-3 flex h-full flex-col">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] opacity-70">{nb.subject || "Notebook"}</span>
          <div className="mt-3 rounded-md bg-white/85 px-3 py-2 text-ink shadow-sm">
            <h3 className="font-serif text-2xl font-semibold leading-tight">{nb.title}</h3>
          </div>
          <div className="mt-auto space-y-1 font-mono text-xs opacity-80">
            <p>
              {nb.documents ?? 0} document{nb.documents === 1 ? "" : "s"} · {nb.pages ?? 0} pages
            </p>
            {nb.due ? <p className="font-semibold">{nb.due} cards due today</p> : <p>Nothing due</p>}
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export default function Library() {
  const [notebooks, setNotebooks] = useState<Notebook[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [color, setColor] = useState(COVERS[0]);
  const navigate = useNavigate();

  useEffect(() => {
    api.notebooks().then(setNotebooks);
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    const nb = await api.createNotebook({ title, subject, color });
    navigate(`/n/${nb._id}`);
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Brand />
        <div className="flex items-center gap-6">
          <AiKeyMenu />
          <a href="https://github.com/m-umer-mustafa/margin" className="font-mono text-xs uppercase tracking-[0.2em] text-ink-soft hover:text-ink">
            Source
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-20">
        <section className="grid gap-10 py-10 md:grid-cols-[1.2fr_1fr] md:items-end">
          <div>
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-serif text-5xl leading-[1.05] tracking-tight md:text-6xl"
            >
              Your lecture notes,
              <br />
              <em className="marker on">answering back.</em>
            </motion.h1>
            <p className="mt-5 max-w-xl text-lg text-ink-soft">
              Drop in PDFs. Ask anything. Every answer is grounded in your own notes and cited to the page, and Margin turns each chapter into flashcards that come back right before you forget them.
            </p>
          </div>
          <ul className="space-y-2 font-mono text-sm text-ink-soft">
            {[
              "Hybrid search: embeddings + BM25",
              "Streaming answers with page citations",
              "SM-2 spaced repetition",
              "Works offline-first with local models",
            ].map((t, i) => (
              <motion.li key={t} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.07 }}>
                <span className="mr-2 text-margin">-</span>
                {t}
              </motion.li>
            ))}
          </ul>
        </section>

        <div className="mb-5 flex items-end justify-between border-b-2 border-ink pb-2">
          <h2 className="font-serif text-2xl">Your shelf</h2>
          <button onClick={() => setCreating(true)} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper transition hover:bg-ink/85 active:scale-[0.97]">
            New notebook
          </button>
        </div>

        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
          {notebooks?.map((nb, i) => <Cover key={nb._id} nb={nb} index={i} />)}
          <motion.button
            onClick={() => setCreating(true)}
            whileHover={{ y: -6 }}
            className="grid aspect-[3/4] place-items-center rounded-xl border-2 border-dashed border-ink/25 text-ink-soft transition hover:border-ink/50 hover:text-ink"
          >
            <span className="font-serif text-lg">+ New notebook</span>
          </motion.button>
        </div>
      </main>

      <AnimatePresence>
        {creating && (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCreating(false)}
          >
            <motion.form
              onSubmit={create}
              onClick={(e) => e.stopPropagation()}
              initial={{ y: 30, rotate: -1.5, opacity: 0 }}
              animate={{ y: 0, rotate: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              className="ruled paper-shadow w-full max-w-md space-y-4 rounded-lg p-8 pl-16"
            >
              <h3 className="font-serif text-3xl">New notebook</h3>
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title, e.g. Computer Networks"
                className="w-full border-b border-ink/30 bg-transparent py-2 font-serif text-xl outline-none focus:border-ink"
              />
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Course code (optional)"
                className="w-full border-b border-ink/30 bg-transparent py-2 font-mono text-sm outline-none focus:border-ink"
              />
              <div className="flex gap-2">
                {COVERS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setColor(c)}
                    aria-label={`Cover colour ${c}`}
                    className={`h-8 w-8 rounded-full transition ${color === c ? "scale-110 ring-2 ring-ink ring-offset-2" : ""}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
              <button disabled={!title.trim()} className="w-full rounded-full bg-ink py-3 font-medium text-paper disabled:opacity-40">
                Create
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
