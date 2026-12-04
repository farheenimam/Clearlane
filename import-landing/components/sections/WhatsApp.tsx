"use client";

import { useRef, useState } from "react";
import { gsap } from "gsap";
import { useSectionAnim } from "@/lib/useSectionAnim";
import { BRAND_NAME } from "@/lib/config";
import Floating, { FloatingElement } from "../Floating";

/**
 * SECTION 07: WhatsApp first experience (charcoal).
 * Messages appear one by one as the phone scrolls through the viewport (scrubbed).
 * Tune: CHAT_START / CHAT_END, and the gaps inside the timeline below.
 */
const CHAT_START = "top 78%";
const CHAT_END = "bottom 62%";

const URDU =
  "آپ کی انوائس میں 1,200 یونٹ ہیں، لیکن پیکنگ لسٹ میں 1,000 یونٹ ہیں۔ سپلائر سے پیکنگ لسٹ درست کروانی ہوگی۔";
const URDU_VERDICT = "فیصلہ: پہلے درست کریں";
const URDU_ASK = "کیا آپ سپلائر کو پیغام بھیجنے کی منظوری دیتے ہیں؟";
const GLOSS =
  "Your invoice shows 1,200 units, but the packing list shows 1,000 units. The supplier will need to correct the packing list.";
const DRAFT = {
  en: "Hello, the commercial invoice shows 1,200 units but the packing list shows 1,000 units. Please send a corrected packing list so we can proceed with the Goods Declaration.",
  zh: "你好，商业发票显示数量为1,200件，但装箱单显示为1,000件。请提供更正后的装箱单，以便我们办理货物申报。",
};

const WAVE = [8, 14, 20, 12, 24, 16, 10, 22, 14, 8, 18, 12, 6, 16, 10];

function Thumb({ label }: { label: string }) {
  return (
    <div className="w-[64px]">
      <div className="paper !p-1.5">
        <div className="h-1 w-3/4 bg-charcoal/40" />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="mt-1 h-[3px] bg-charcoal/15" />
        ))}
        <div className="mt-1.5 h-[3px] w-1/2 bg-copper/70" />
      </div>
      <p className="mt-1 text-center font-mono text-[9px] text-ivory/70">{label}</p>
    </div>
  );
}

export default function WhatsApp() {
  const ref = useRef<HTMLElement>(null);
  const [approved, setApproved] = useState(false);
  const [lang, setLang] = useState<"en" | "zh">("en");

  useSectionAnim(ref, (q) => {
    const phone = q(".chat")[0] as HTMLElement;
    gsap.set(q(".m"), { autoAlpha: 0, y: 18 });
    gsap.set(q(".typing"), { autoAlpha: 0, y: 12 });
    const tl = gsap.timeline({
      defaults: { ease: "power2.out" },
      scrollTrigger: { trigger: phone, start: CHAT_START, end: CHAT_END, scrub: 0.6 },
    });
    tl.to(q(".m1"), { autoAlpha: 1, y: 0, duration: 1 })
      .to(q(".m1b"), { autoAlpha: 1, y: 0, duration: 1 }, ">+0.3")
      .to(q(".typing"), { autoAlpha: 1, y: 0, duration: 0.6 }, ">+0.3")
      .to(q(".typing"), { autoAlpha: 0, duration: 0.4 }, ">+0.8")
      .to(q(".m2"), { autoAlpha: 1, y: 0, duration: 1.2 }, "<")
      .to(q(".m3"), { autoAlpha: 1, y: 0, duration: 1 }, ">+0.4");
  });

  return (
    <section ref={ref} id="whatsapp" aria-labelledby="wa-title" className="section py-28 md:py-40">
      <div aria-hidden="true" className="glow glow-blue left-[-12%] top-[15%] h-[520px] w-[640px]" />
      <div className="mx-auto grid max-w-content gap-16 px-6 md:grid-cols-12 md:items-center">
        <div className="md:col-span-5">
          <p className="eyebrow text-copper-light" data-r>
            WhatsApp first
          </p>
          <h2 id="wa-title" className="h2 mt-6" data-r>
            Verification that lives in <em>WhatsApp.</em>
          </h2>
          <p className="lede mt-8" data-r>
            Send photos, PDFs or voice notes, just as you do today. You get a clear explanation in Urdu and one of three
            verdicts: clear, fix first, or hold risk.
          </p>
          <p className="lede mt-5" data-r>
            Approve, and a correction request is drafted for your supplier in English or Chinese. Revised documents are
            rechecked automatically.
          </p>
          <ul className="mt-9 flex flex-wrap gap-2.5" data-r>
            {[
              ["bg-signal-ok", "Clear"],
              ["bg-copper", "Fix first"],
              ["bg-signal", "Hold risk"],
            ].map(([c, l]) => (
              <li key={l} className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] text-ivory/85">
                <span className={`h-2 w-2 rounded-full ${c}`} aria-hidden="true" />
                {l}
              </li>
            ))}
          </ul>
        </div>

        <Floating className="relative md:col-span-7">
          <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-copper/20 blur-[90px]" />
          <FloatingElement depth={0.35} bob={1.5} className="relative">
          <div
            role="group"
            aria-label="Sample chat between an importer and the platform"
            className="chat glass mx-auto w-full max-w-[420px] rounded-[34px] p-3 shadow-[0_60px_120px_-40px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.04)]"
          >
            <div className="flex items-center gap-3 border-b border-ivory/10 px-3 pb-3 pt-2">
              <span className="grid h-9 w-9 place-items-center bg-copper-btn font-serif text-[17px] text-ivory" aria-hidden="true">
                {BRAND_NAME.charAt(0)}
              </span>
              <div>
                <p className="text-[14px] font-semibold text-ivory">{BRAND_NAME}</p>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ivory/60">Sample conversation</p>
              </div>
            </div>

            <div className="space-y-4 px-2 py-5">
              {/* importer: three document photos */}
              <div className="m m1 flex justify-end">
                <div className="rounded-2xl rounded-br-sm bg-ivory px-3 pb-2 pt-3 text-charcoal">
                  <div className="flex gap-2.5 rounded-md bg-charcoal px-2.5 pb-1.5 pt-2.5">
                    <Thumb label="Invoice" />
                    <Thumb label="Packing list" />
                    <Thumb label="Bill of lading" />
                  </div>
                  <p className="mt-2 text-[12px] text-charcoal/75">3 photos</p>
                </div>
              </div>

              {/* importer: voice note */}
              <div className="m m1b flex justify-end">
                <div className="flex items-center gap-3 rounded-2xl rounded-br-sm bg-ivory px-4 py-3 text-charcoal">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-charcoal text-ivory" aria-hidden="true">
                    <svg width="10" height="10" viewBox="0 0 10 10">
                      <path d="M2 1l7 4-7 4z" fill="currentColor" />
                    </svg>
                  </span>
                  <span className="flex h-6 items-center gap-[3px]" aria-hidden="true">
                    {WAVE.map((h, i) => (
                      <span key={i} className="w-[3px] rounded-full bg-charcoal/60" style={{ height: h }} />
                    ))}
                  </span>
                  <span className="font-mono text-[11px] text-charcoal/75">Voice note</span>
                </div>
              </div>

              {/* platform: typing, then the Urdu reply (stacked in one grid cell) */}
              <div className="grid">
                <div className="typing col-start-1 row-start-1 flex h-9 w-16 items-center justify-center gap-1 rounded-2xl rounded-bl-sm bg-charcoal-700" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 rounded-full bg-ivory/60" />
                  ))}
                </div>
                <div className="m m2 col-start-1 row-start-1 max-w-[92%] rounded-2xl rounded-bl-sm border border-ivory/10 bg-charcoal-700 px-4 py-3.5">
                  <p dir="rtl" lang="ur" className="font-urdu text-[17px] leading-[2.3] text-ivory">
                    {URDU}
                  </p>
                  <p className="mt-2 border-t border-ivory/10 pt-2 text-[12.5px] leading-relaxed text-ivory/75">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ivory/60">English gloss </span>
                    {GLOSS}
                  </p>
                  <p
                    dir="rtl"
                    lang="ur"
                    className="mt-3 inline-flex items-center gap-2 rounded-full bg-copper-btn px-4 py-1 font-urdu text-[15px] leading-[2.1] text-ivory"
                  >
                    {URDU_VERDICT}
                  </p>
                  <p className="mt-1 text-[11px] text-ivory/65">Verdict: fix first</p>
                </div>
              </div>

              {/* platform: ask for approval */}
              <div className="m m3 max-w-[92%] rounded-2xl rounded-bl-sm border border-ivory/10 bg-charcoal-700 px-4 py-3.5">
                <p dir="rtl" lang="ur" className="font-urdu text-[16px] leading-[2.2] text-ivory">
                  {URDU_ASK}
                </p>
                <p className="mt-1 text-[12px] text-ivory/70">Do you approve sending a message to the supplier?</p>
                <button
                  type="button"
                  onClick={() => setApproved(true)}
                  disabled={approved}
                  aria-pressed={approved}
                  className="mt-3 w-full rounded-full bg-copper-btn px-5 py-2.5 text-[14px] font-semibold text-ivory transition-colors hover:bg-copper-deep disabled:cursor-default disabled:bg-charcoal disabled:text-ivory disabled:ring-1 disabled:ring-ivory/30"
                >
                  {approved ? "Approved" : "Approve supplier message"}
                </button>
              </div>

              {/* after approval: the drafted supplier message */}
              {approved && (
                <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-copper/50 bg-charcoal-700 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-copper-light">
                      Draft message to supplier
                    </p>
                    <div className="flex overflow-hidden rounded-full border border-ivory/25 text-[11px]" role="group" aria-label="Draft language">
                      {(["en", "zh"] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          aria-pressed={lang === l}
                          onClick={() => setLang(l)}
                          className={`px-2.5 py-0.5 ${lang === l ? "bg-ivory text-charcoal" : "text-ivory/80"}`}
                        >
                          {l === "en" ? "EN" : "中文"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p lang={lang === "en" ? "en" : "zh"} className="mt-3 text-[13.5px] leading-relaxed text-ivory">
                    {DRAFT[lang]}
                  </p>
                </div>
              )}
            </div>
          </div>
          </FloatingElement>
        </Floating>
      </div>
    </section>
  );
}
