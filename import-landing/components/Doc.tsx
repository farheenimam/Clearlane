import type { CSSProperties } from "react";
import { DOCS, type DocKind, type DocRow } from "@/lib/docs";

type Props = {
  kind: DocKind;
  rows?: DocRow[];
  /** Show only the rows that carry an extractable field. */
  compact?: boolean;
  /** Outline one field in copper with a small note. */
  mark?: { field: string; note: string };
  className?: string;
  style?: CSSProperties;
};

/**
 * Paper document. All sizes are in em, so the parent controls scale through font-size.
 * Rows carry `data-f` so the hero timeline can highlight extracted fields.
 */
export default function Doc({ kind, rows, compact, mark, className = "", style }: Props) {
  const d = DOCS[kind];
  const list = (rows ?? d.rows).filter((r) => !compact || r.f);

  return (
    <article className={`paper ${className}`} style={style} data-doc={kind} aria-label={`Sample ${d.title}`}>
      <header className="flex min-h-[3.6em] items-start justify-between gap-2 border-b border-charcoal/15 pb-[0.7em]">
        <div className="min-w-0">
          <p className="font-mono text-[0.64em] uppercase tracking-[0.14em] text-charcoal/65">{d.ref}</p>
          <h3 className="mt-[0.2em] font-serif text-[1.25em] leading-[1.1] text-charcoal">{d.title}</h3>
        </div>
        <span className="shrink-0 border border-charcoal/35 px-[0.5em] py-[0.15em] font-mono text-[0.56em] uppercase tracking-[0.14em] text-charcoal/70">
          Sample
        </span>
      </header>
      <dl className="mt-[0.4em]">
        {list.map((r) => {
          const marked = mark && r.f === mark.field;
          return (
            <div
              key={r.k}
              data-f={r.f}
              className={`h-f relative flex min-h-[2.7em] items-center justify-between gap-[0.8em] border-b border-charcoal/10 px-[0.3em] ${
                marked ? "doc-mark" : ""
              }`}
            >
              <dt className="font-mono text-[0.68em] uppercase tracking-[0.1em] text-charcoal/65">{r.k}</dt>
              <dd className="text-right font-mono text-[0.82em] leading-tight text-charcoal">{r.v}</dd>
              {marked && mark && <span className="doc-mark-note">{mark.note}</span>}
            </div>
          );
        })}
      </dl>
    </article>
  );
}
