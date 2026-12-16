import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { KEYS_URL, maskKey, useAiKey, useAiKeyForm } from "../lib/aiKey";

let serverKeyOnce: Promise<boolean> | null = null;
/** Whether the server has its own key. Asked once per page load. */
function useServerKey() {
  const [serverKey, setServerKey] = useState(false);
  useEffect(() => {
    serverKeyOnce ??= fetch("/api/health")
      .then((r) => r.json())
      .then((h) => Boolean(h.serverKey))
      .catch(() => false);
    serverKeyOnce.then(setServerKey);
  }, []);
  return serverKey;
}

/** True when answers and flashcards will be written by Claude. */
export function useClaudeOn() {
  const key = useAiKey();
  const serverKey = useServerKey();
  return Boolean(key) || serverKey;
}

/** A sticky note pinned to the header: add your own Anthropic API key to let Claude write answers. */
export default function AiKeyMenu() {
  const [open, setOpen] = useState(false);
  const form = useAiKeyForm();
  const serverKey = useServerKey();
  const on = Boolean(form.saved) || serverKey;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="group font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft hover:text-ink">
        <span className={`marker px-0.5 ${on ? "on" : ""}`}>{on ? "Answers by Claude" : "Local mode"}</span>
        <span className="ml-2 text-margin">{on ? "key" : "+ add key"}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -12, rotate: 3 }}
            animate={{ opacity: 1, y: 0, rotate: 1.2 }}
            exit={{ opacity: 0, y: -8, rotate: 3, transition: { duration: 0.14 } }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }}
            style={{ transformOrigin: "top right" }}
            className="paper-shadow absolute right-0 top-9 z-50 w-80 bg-marker/95 p-5 text-ink"
          >
            {/* tape */}
            <span className="absolute -top-2.5 left-1/2 h-5 w-20 -translate-x-1/2 -rotate-2 bg-white/60 shadow-sm" />
            <p className="font-serif text-xl font-semibold leading-tight">Let Claude write the answers</p>
            <p className="mt-2 text-[13px] leading-relaxed">
              With your own Anthropic API key, Claude writes cited answers and flashcards from your notes. Without one, Margin quotes the best passages
              directly, with the same citations.
            </p>

            {form.saved ? (
              <div className="mt-4 flex items-center justify-between border-t border-ink/20 pt-3">
                <span className="font-mono text-xs">{maskKey(form.saved)}</span>
                <button onClick={form.remove} className="font-mono text-[11px] uppercase tracking-widest text-margin hover:underline">
                  Remove
                </button>
              </div>
            ) : (
              <form
                className="mt-4 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  form.save();
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-ant-..."
                  value={form.draft}
                  onChange={(e) => form.setDraft(e.target.value)}
                  className="w-full border-0 border-b-2 border-ink/40 bg-transparent px-0 py-1.5 font-mono text-sm outline-none placeholder:text-ink/40 focus:border-ink"
                />
                {form.error && <p className="font-mono text-[11px] text-margin">{form.error}</p>}
                <button
                  disabled={!form.draft.trim() || form.checking}
                  className="mt-1 w-full bg-ink py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-paper transition hover:bg-ink-soft active:scale-[0.98] disabled:opacity-40"
                >
                  {form.checking ? "Checking..." : "Check and save"}
                </button>
              </form>
            )}

            <p className="mt-4 text-[11px] leading-relaxed text-ink-soft">
              The key stays in this browser and is only sent to this app's server with AI requests. It is never stored there, and usage is billed to your
              Anthropic account.{" "}
              <a href={KEYS_URL} target="_blank" rel="noreferrer" className="underline">
                Get a key
              </a>
            </p>
            {serverKey && !form.saved && <p className="mt-2 text-[11px] font-semibold">This server already has a key, so Claude is on for everyone.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
