import { Link } from "react-router-dom";

export default function Brand() {
  return (
    <Link to="/" className="group inline-flex items-baseline gap-2">
      <span className="font-serif text-3xl font-semibold tracking-tight">
        <span className="marker px-0.5">Margin</span>
      </span>
      <span className="hidden font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft sm:inline">ask your notes</span>
    </Link>
  );
}
