import { motion, useReducedMotion } from "motion/react";

const STAGE_LABEL: Record<string, string> = {
  uploading: "Uploading",
  reading: "Reading the pages",
  queued: "Waiting for the file ahead of it",
  embedding: "Reading every passage",
  ideas: "Finding the key ideas",
  cards: "Writing flashcards",
};

/** Three pencil strokes that write themselves across the card, over and over. */
function Scribble() {
  const reduce = useReducedMotion();
  return (
    <span className="mt-2 block space-y-1.5" aria-hidden>
      {[92, 74, 58].map((w, i) => (
        <motion.span
          key={i}
          className="block h-[3px] origin-left rounded-full bg-ink/15"
          style={{ width: `${w}%` }}
          initial={{ scaleX: 0 }}
          animate={reduce ? { scaleX: 1 } : { scaleX: [0, 1, 1, 0], opacity: [1, 1, 1, 0] }}
          transition={reduce ? { duration: 0 } : { duration: 2.4, times: [0, 0.45, 0.85, 1], repeat: Infinity, delay: i * 0.35, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

/**
 * Progress for one file: a marker-yellow bar that fills as bytes upload and passages
 * are embedded. With no number to show yet (reading pages, waiting) it sweeps instead.
 */
export function IndexingStatus({ stage, progress }: { stage: string; progress?: number }) {
  const reduce = useReducedMotion();
  const known = typeof progress === "number" && stage !== "reading" && stage !== "queued";
  return (
    <div className="mt-2" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] text-ink-soft">
        <motion.span key={stage} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}>
          {STAGE_LABEL[stage] ?? "Indexing"}
          {!known && "..."}
        </motion.span>
        {known && <span className="tabular-nums">{Math.round(progress!)}%</span>}
      </div>
      <div className="relative mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/10">
        {known ? (
          <motion.div
            className="absolute inset-y-0 left-0 rounded-full bg-marker"
            initial={false}
            animate={{ width: `${Math.max(4, progress!)}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 22 }}
          />
        ) : (
          <motion.div
            className="absolute inset-y-0 w-1/3 rounded-full bg-marker"
            animate={reduce ? { x: "100%" } : { x: ["-110%", "310%"] }}
            transition={reduce ? { duration: 0 } : { duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
      </div>
      <Scribble />
    </div>
  );
}

/** A one-off highlighter swipe across a card when its document finishes indexing. */
export function ReadyFlash() {
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0 origin-left rounded-md bg-marker/60"
      initial={{ scaleX: 0, opacity: 1 }}
      animate={{ scaleX: [0, 1, 1], opacity: [1, 1, 0] }}
      transition={{ duration: 1.3, times: [0, 0.4, 1], ease: "easeOut" }}
    />
  );
}
