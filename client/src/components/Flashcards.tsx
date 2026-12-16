import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, intervalLabel, type Card } from "../lib/api";
import { nextInterval } from "../lib/srs";

const GRADES = [
  { grade: 0, label: "Again", key: "1", cls: "border-margin text-margin hover:bg-margin hover:text-white" },
  { grade: 3, label: "Hard", key: "2", cls: "border-ink/40 text-ink hover:bg-ink hover:text-paper" },
  { grade: 4, label: "Good", key: "3", cls: "border-mint text-ink hover:bg-mint" },
  { grade: 5, label: "Easy", key: "4", cls: "border-ink text-ink hover:bg-marker" },
];

/** Long cards (fill-in-the-blank sentences) get smaller type so they fit the card on a phone. */
function faceSize(text: string, face: "front" | "back") {
  const n = text.length;
  if (face === "front") return n < 60 ? "text-2xl sm:text-3xl" : n < 150 ? "text-xl sm:text-2xl" : "text-lg sm:text-xl";
  return n < 80 ? "text-xl sm:text-2xl" : n < 180 ? "text-lg sm:text-xl" : "text-base sm:text-lg";
}
export default function Flashcards({ notebookId, onReviewed }: { notebookId: string; onReviewed: () => void }) {
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [all, setAll] = useState<Card[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [mode, setMode] = useState<"review" | "browse">("review");

  useEffect(() => {
    api.cards(notebookId, true).then(setQueue);
    api.cards(notebookId, false).then(setAll);
  }, [notebookId]);

  const card = queue?.[0];

  async function grade(g: number) {
    if (!card) return;
    await api.review(card._id, g);
    setFlipped(false);
    setDone((d) => d + 1);
    // "Again" puts the card at the back of this session's queue.
    setQueue((q) => (q ? (g === 0 ? [...q.slice(1), { ...card, reps: 0 }] : q.slice(1)) : q));
    onReviewed();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (mode !== "review" || !card) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
      const g = GRADES.find((x) => x.key === e.key);
      if (g && flipped) grade(g.grade);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const total = done + (queue?.length ?? 0);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-full bg-paper-2 p-1 font-mono text-xs uppercase tracking-wider">
          {(["review", "browse"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`whitespace-nowrap rounded-full px-3 py-1.5 transition sm:px-4 ${mode === m ? "bg-ink text-paper" : "text-ink-soft"}`}>
              {m === "review" ? "Review due" : `All cards (${all.length})`}
            </button>
          ))}
        </div>
        {mode === "review" && total > 0 && (
          <span className="font-mono text-sm text-ink-soft">
            {done} / {total}
          </span>
        )}
      </div>

      {mode === "review" && total > 0 && (
        <div className="mb-8 h-1.5 overflow-hidden rounded-full bg-ink/10">
          <motion.div className="h-full bg-ink" animate={{ width: `${(done / total) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
      )}

      {mode === "review" &&
        (card ? (
          <div className="mx-auto max-w-2xl">
            <div className="flip-scene">
              <AnimatePresence mode="wait">
                <motion.div
                  key={card._id + done}
                  initial={{ x: 60, opacity: 0, rotate: 2 }}
                  animate={{ x: 0, opacity: 1, rotate: 0 }}
                  exit={{ x: -80, opacity: 0, rotate: -3 }}
                  transition={{ type: "spring", stiffness: 260, damping: 26 }}
                >
                  <motion.button
                    onClick={() => setFlipped((f) => !f)}
                    animate={{ rotateY: flipped ? 180 : 0 }}
                    transition={{ type: "spring", stiffness: 180, damping: 22 }}
                    style={{ transformStyle: "preserve-3d" }}
                    className="relative block h-[22rem] w-full text-left sm:h-80"
                    aria-label={flipped ? "Show question" : "Show answer"}
                  >
                    <div className="ruled paper-shadow backface-hidden absolute inset-0 flex flex-col gap-3 rounded-xl p-5 pl-14 sm:p-8 sm:pl-20">
                      <span className="line-clamp-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">Question · {card.document?.title} · p.{card.page}</span>
                      <p className={`my-auto min-h-0 overflow-y-auto font-serif leading-snug [overflow-wrap:anywhere] ${faceSize(card.front, "front")}`}>{card.front}</p>
                      <span className="font-mono text-xs text-ink-soft">
                        <span className="[@media(hover:none)]:hidden">Click or press Space to flip</span>
                        <span className="hidden [@media(hover:none)]:inline">Tap to flip</span>
                      </span>
                    </div>
                    <div
                      className="paper-shadow backface-hidden absolute inset-0 flex flex-col gap-3 rounded-xl bg-ink p-5 text-paper sm:p-8"
                      style={{ transform: "rotateY(180deg)" }}
                    >
                      <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">Answer</span>
                      <p className={`my-auto min-h-0 overflow-y-auto font-serif leading-relaxed [overflow-wrap:anywhere] ${faceSize(card.back, "back")}`}>{card.back}</p>
                      <span className="font-mono text-xs text-paper/50">{card.source === "claude" ? "Written by Claude from your notes" : "Extracted from your notes"}</span>
                    </div>
                  </motion.button>
                </motion.div>
              </AnimatePresence>
            </div>
            <AnimatePresence>
              {flipped && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 grid grid-cols-4 gap-2 sm:gap-3">
                  {GRADES.map((g) => (
                    <button key={g.grade} onClick={() => grade(g.grade)} className={`rounded-lg border-2 bg-white px-1 py-3 transition active:scale-[0.97] ${g.cls}`}>
                      <span className="block text-sm font-medium sm:text-base">{g.label}</span>
                      <span className="block font-mono text-[11px] opacity-70 sm:text-xs">
                        {intervalLabel(nextInterval(card, g.grade))}
                        <span className="hidden sm:inline"> · {g.key}</span>
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : queue ? (
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto max-w-md py-16 text-center">
            <motion.div
              initial={{ rotate: -25, scale: 2, opacity: 0 }}
              animate={{ rotate: -8, scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.1 }}
              className="mx-auto mb-6 inline-block rounded-md border-4 border-margin px-5 py-2 font-mono text-xl font-bold uppercase tracking-[0.2em] text-margin"
            >
              All caught up
            </motion.div>
            <p className="font-serif text-xl text-ink-soft">
              {done ? `You reviewed ${done} card${done > 1 ? "s" : ""}. ` : ""}Nothing else is due. Margin will bring cards back right before you would forget them.
            </p>
          </motion.div>
        ) : null)}

      {mode === "browse" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {all.map((c, i) => (
            <motion.div
              key={c._id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i, 12) * 0.03 }}
              className="rounded-lg border border-ink/10 bg-white p-4"
            >
              <p className="font-serif text-lg leading-snug">{c.front}</p>
              <p className="mt-2 text-sm text-ink-soft">{c.back}</p>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-wider text-ink-soft">
                p.{c.page} · next in {intervalLabel(Math.max(0, Math.round((Date.parse(c.due) - Date.now()) / 86400000)))}
              </p>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
