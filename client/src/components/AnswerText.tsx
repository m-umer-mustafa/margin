import { Fragment, type ReactNode } from "react";

type Props = { text: string; active: number | null; onCite: (n: number | null) => void; streaming?: boolean };

/** Renders **bold** and [n] citations inside one line of text. */
function inline(line: string, active: number | null, onCite: Props["onCite"]): ReactNode[] {
  return line.split(/(\*\*[^*]+\*\*|\[\d+\])/g).map((part, i) => {
    const cite = /^\[(\d+)\]$/.exec(part);
    if (cite) {
      const n = Number(cite[1]);
      return (
        <button
          key={i}
          onMouseEnter={() => onCite(n)}
          onMouseLeave={() => onCite(null)}
          onFocus={() => onCite(n)}
          onBlur={() => onCite(null)}
          className={`mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded px-1 align-[0.2em] font-mono text-[11px] leading-none font-medium transition ${
            active === n ? "bg-ink text-marker" : "bg-marker text-ink hover:bg-ink hover:text-marker"
          }`}
          aria-label={`Source ${n}`}
        >
          {n}
        </button>
      );
    }
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/** A tiny renderer for the answer format: paragraphs, "- " bullets, bold and citations. */
export default function AnswerText({ text, active, onCite, streaming }: Props) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 font-serif text-[1.15rem] leading-8">
      {blocks.map((block, bi) => {
        const lines = block.split("\n");
        const isList = lines.every((l) => /^\s*[-*] /.test(l) || !l.trim());
        if (isList) {
          return (
            <ul key={bi} className="space-y-1.5">
              {lines
                .filter((l) => l.trim())
                .map((l, li) => (
                  <li key={li} className="relative pl-5">
                    <span className="absolute left-0 text-margin">-</span>
                    {inline(l.replace(/^\s*[-*] /, ""), active, onCite)}
                  </li>
                ))}
            </ul>
          );
        }
        return <p key={bi}>{inline(block, active, onCite)}</p>;
      })}
      {streaming && <span className="ml-0.5 inline-block h-5 w-2 translate-y-1 animate-pulse bg-ink/70" />}
    </div>
  );
}
