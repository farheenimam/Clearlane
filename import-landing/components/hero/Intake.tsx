/**
 * Hero step 02, Intake: the importer sends supplier documents on WhatsApp and each one is identified
 * (type, language, format). Reuses the timeline hooks of the old bay plan beat:
 * .h-bay (panel tilts in), .h-bay-slot (incoming messages, staggered), .h-bay-hit (results card), .h-bay-label (title).
 */

const INCOMING = [
  { name: "invoice_shenzhen.jpg", kind: "Photo", size: "2.4 MB" },
  { name: "packing-list.pdf", kind: "PDF", size: "380 KB" },
  { name: "BL_scan.pdf", kind: "Scan", size: "1.1 MB" },
];

const IDENTIFIED = [
  { doc: "Commercial invoice", meta: "English · Photo", q: "Readable" },
  { doc: "Packing list", meta: "中文 Chinese · PDF", q: "Readable" },
  { doc: "Bill of lading", meta: "English · Scan", q: "Readable" },
  { doc: "Voice note", meta: "اردو Urdu · 0:12", q: "Transcribed" },
];

export default function Intake() {
  return (
    <div className="h-bay pointer-events-none absolute inset-0 z-[2] flex items-center justify-center px-4" aria-hidden="true">
      <div className="w-[min(980px,94vw)]">
        <div className="h-bay-label mb-6 text-center">
          <p className="eyebrow justify-center text-copper-light">Step 02 · Intake</p>
          <p className="mt-3 font-serif text-[clamp(1.6rem,3vw,2.6rem)] font-light leading-tight text-ivory">
            Send it the way you already do. <span className="italic text-copper-light">On WhatsApp.</span>
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_1.15fr]">
          {/* incoming WhatsApp messages */}
          <div className="glass hidden rounded-[26px] p-4 md:block">
            <div className="flex items-center gap-3 border-b border-white/[0.07] pb-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#1f7a4d]/30 text-[15px] text-[#7ee2a8]">✓</span>
              <div>
                <p className="text-[13px] font-semibold text-ivory">Karachi Home Imports</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ivory/45">WhatsApp · importer</p>
              </div>
            </div>
            <ul className="mt-4 space-y-2.5">
              {INCOMING.map((m) => (
                <li key={m.name} className="h-bay-slot ml-auto flex w-[88%] items-center gap-3 rounded-2xl rounded-br-sm border border-white/[0.07] bg-[#1d3b2c]/60 p-2.5">
                  <span className="grid h-11 w-9 shrink-0 place-items-center rounded-md bg-ivory/90 font-mono text-[8px] font-semibold uppercase text-charcoal">
                    {m.kind}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-ivory">{m.name}</span>
                    <span className="font-mono text-[10px] text-ivory/45">{m.size}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#7ee2a8]">✓✓</span>
                </li>
              ))}
              <li className="h-bay-slot ml-auto flex w-[70%] items-center gap-2.5 rounded-2xl rounded-br-sm border border-white/[0.07] bg-[#1d3b2c]/60 px-3 py-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-ivory/90 text-[10px] text-charcoal">▶</span>
                <span className="flex h-5 flex-1 items-center gap-[3px]">
                  {[8, 14, 6, 18, 10, 16, 7, 12, 15, 9, 13, 6].map((h, i) => (
                    <span key={i} className="w-[3px] rounded-full bg-ivory/60" style={{ height: h }} />
                  ))}
                </span>
                <span className="font-mono text-[10px] text-ivory/50">0:12</span>
              </li>
            </ul>
          </div>

          {/* what the platform identified */}
          <div className="h-bay-hit glass relative overflow-hidden rounded-[26px] p-5 shadow-[0_0_0_1px_rgba(240,122,46,0.2),0_30px_80px_-30px_rgba(240,122,46,0.45)]">
            <div className="absolute inset-0 -z-10 bg-[radial-gradient(80%_60%_at_100%_0%,rgba(240,122,46,0.16),transparent_60%)]" />
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ivory/55">Identified</p>
              <span className="inline-flex items-center gap-2 rounded-full border border-signal-ok/40 bg-signal-ok/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-signal-ok">
                <span className="h-1.5 w-1.5 rounded-full bg-signal-ok" /> Ready to read
              </span>
            </div>
            <ul className="mt-4 divide-y divide-white/[0.06]">
              {IDENTIFIED.map((d) => (
                <li key={d.doc} className="flex items-center gap-3 py-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-copper/30 bg-copper/10 text-[13px] text-copper-light">✓</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] text-ivory">{d.doc}</span>
                    <span className="font-mono text-[11px] text-ivory/50">{d.meta}</span>
                  </span>
                  <span className="font-mono text-[10.5px] text-ivory/60">{d.q}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-white/[0.06] pt-3 text-[12.5px] leading-relaxed text-ivory/55">
              Type, language and image quality checked before a single field is read.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
