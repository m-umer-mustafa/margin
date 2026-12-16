import { motion } from "motion/react";
import type { Source } from "../lib/api";

const splitSentences = (t: string) => t.split(/(?<=[.!?])\s+(?=[A-Z0-9("'])/);

/**
 * Shows the retrieved passages. When a citation is active, only the sentences
 * the answer actually used are highlighted, so you can see exactly where it came from.
 */
export default function SourceList({
  sources,
  active,
  onHover,
  answer = "",
}: {
  sources: Source[];
  active: number | null;
  onHover: (n: number | null) => void;
  answer?: string;
}) {
  if (!sources.length)
    return <p className="font-serif italic text-ink-soft">Sources from your notes will appear here when you ask something.</p>;
  const normAnswer = answer.replace(/\s+/g, " ").toLowerCase();
  return (
    <ol className="space-y-3">
      {sources.map((s, i) => {
        const n = i + 1;
        const on = active === n;
        const sents = splitSentences(s.text);
        const used = sents.map((x) => normAnswer.includes(x.slice(0, 45).toLowerCase()));
        const anyUsed = used.some(Boolean);
        return (
          <motion.li
            key={`${s.document}-${s.page}-${i}`}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0, scale: on ? 1.02 : 1 }}
            transition={{ delay: i * 0.06, type: "spring", stiffness: 260, damping: 24 }}
            onMouseEnter={() => onHover(n)}
            onMouseLeave={() => onHover(null)}
            className={`rounded-lg border bg-white p-4 transition-colors ${on ? "border-ink shadow-lg" : "border-ink/10"}`}
          >
            <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-ink-soft">
              <span className="flex min-w-0 items-center gap-2">
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded ${on ? "bg-ink text-marker" : "bg-marker text-ink"}`}>{n}</span>
                <span className="truncate">{s.docTitle}</span>
              </span>
              <span className="shrink-0">p. {s.page}</span>
            </div>
            <p className={`font-serif text-[0.95rem] leading-6 text-ink/85 ${on ? "" : "line-clamp-4"}`}>
              {sents.map((x, j) => (
                <span key={j} className={`marker ${on && (used[j] || !anyUsed) ? "on" : ""}`}>
                  {x}{" "}
                </span>
              ))}
            </p>
            <div className="mt-2 h-1 overflow-hidden rounded bg-ink/5" title="Semantic similarity">
              <motion.div className="h-full bg-mint" initial={{ width: 0 }} animate={{ width: `${Math.max(5, s.similarity * 100)}%` }} />
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
