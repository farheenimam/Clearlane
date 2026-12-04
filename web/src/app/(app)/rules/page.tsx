"use client";
import { useEffect, useMemo, useState } from "react";
import { Donut, Eyebrow } from "@/components/ui";
import { type Citation } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useI18n } from "@/components/i18n";

type Rule = { id: string; agency: string; product_label: string; hs_prefixes: string[]; standard_ref: string | null; requirement: string;
  required_document: string; status: string; reviewed_by: string | null; citations: (Citation & { page?: number | null })[];
  source: { title: string; url: string; number: string | null; effective_date: string | null; fetched_at: string; sha256: string } | null };

const AGENCY: Record<string, { color: string; what: string }> = {
  PSQCA: { color: "#ff9f62", what: "Product safety and quality" },
  PTA: { color: "#8fb3ff", what: "Telecom equipment" },
  DRAP: { color: "#7fd4a0", what: "Drugs and medical devices" },
};
const colorOf = (a: string) => AGENCY[a]?.color ?? "#b9b4a6";

const Chevron = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    style={{ flex: "none", transition: "transform .25s ease", transform: open ? "rotate(180deg)" : "none" }}><path d="M6 9l6 6 6-6" /></svg>
);
const Tick = () => (
  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-11" /></svg>
);

function RuleCard({ r, open, onToggle }: { r: Rule; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (open) setSeen(true); }, [open]);
  const color = colorOf(r.agency);
  const hs = r.hs_prefixes;
  return (
    <article className="glass lift" style={{ padding: 0, overflow: "hidden", borderInlineStart: `3px solid ${color}`, alignSelf: "start" }}>
      <button type="button" aria-expanded={open} aria-controls={`rule-${r.id}`} onClick={onToggle}
        style={{ display: "grid", gap: 10, width: "100%", padding: "16px 18px", textAlign: "start", background: "transparent", border: 0, borderRadius: 0, color: "inherit", font: "inherit", cursor: "pointer" }}>
        <span className="row between" style={{ gap: 10 }}>
          <span className="row" style={{ gap: 8 }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: color, boxShadow: `0 0 10px ${color}` }} />
            <span className="label">{r.agency}{r.standard_ref ? ` · ${r.standard_ref}` : ""}</span>
          </span>
          <span className="row" style={{ gap: 10 }}>
            <span className={`badge ${r.status === "verified" ? "clear" : "warning"}`} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>{r.status === "verified" && <Tick />}{t(r.status)}</span>
            <Chevron open={open} />
          </span>
        </span>
        <span className="h2" style={{ margin: 0 }}>{r.product_label}</span>
        <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {hs.length === 0
            ? <span className="chip" style={{ color: "var(--ivory-3)" }}>{t("Matched by description")}</span>
            : <>{hs.slice(0, 3).map((h) => <span key={h} className="chip mono">PCT {h}</span>)}{hs.length > 3 && <span className="chip">+{hs.length - 3}</span>}</>}
        </span>
        {!open && <span style={{ fontSize: 13.5, color: "var(--ivory-2)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{r.requirement}</span>}
        <span className="row" style={{ gap: 8, padding: "7px 11px", borderRadius: 10, background: "rgba(255,255,255,.05)", border: "1px solid var(--line)", justifySelf: "start" }}>
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" /></svg>
          <span style={{ fontSize: 12.5 }}><span className="muted">{t("Needs")} </span><b style={{ fontWeight: 600 }}>{r.required_document}</b></span>
        </span>
      </button>

      <div id={`rule-${r.id}`} inert={!open} style={{ display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows .28s ease" }}>
        <div style={{ overflow: "hidden", minHeight: 0 }}>
          {(open || seen) && (
            <div style={{ padding: "2px 18px 18px", display: "grid", gap: 14 }}>
              <hr className="hair" style={{ margin: 0 }} />
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{r.requirement}</p>
              {r.citations.length > 0 && (
                <div style={{ display: "grid", gap: 10 }}>
                  <span className="label">{t("Official wording")}</span>
                  {r.citations.map((c, i) => (
                    <blockquote key={i} style={{ margin: 0, padding: "10px 12px", borderRadius: 10, background: "rgba(0,0,0,.28)", borderInlineStart: `2px solid ${color}`, fontSize: 13, lineHeight: 1.55, color: "var(--ivory-2)" }}>
                      “{c.quote}”
                      {(c.page || c.locator) && <span className="chip" style={{ marginInlineStart: 8, verticalAlign: "middle" }}>{c.page ? t("page {n}", { n: c.page }) : c.locator}</span>}
                    </blockquote>))}
                </div>)}
              {r.source && (
                <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", fontSize: 12.5 }}>
                  <dt className="label">{t("Source")}</dt><dd style={{ margin: 0 }}><a href={r.source.url} target="_blank" rel="noopener noreferrer">{r.source.title}</a></dd>
                  {r.source.number && <><dt className="label">{t("Number")}</dt><dd className="mono" style={{ margin: 0 }}>{r.source.number}</dd></>}
                  {r.source.effective_date && <><dt className="label">{t("Effective")}</dt><dd className="mono" style={{ margin: 0 }}>{r.source.effective_date}</dd></>}
                  <dt className="label">{t("Fetched")}</dt><dd className="mono" style={{ margin: 0 }}>{r.source.fetched_at.slice(0, 10)}</dd>
                  <dt className="label">SHA-256</dt><dd className="mono muted" style={{ margin: 0 }}>{r.source.sha256.slice(0, 16)}…</dd>
                  <dt className="label">{t("Review")}</dt><dd style={{ margin: 0 }}>{r.reviewed_by ? t("Reviewed by {x}", { x: r.reviewed_by }) : t("Not yet reviewed by a clearing agent")}</dd>
                </dl>)}
            </div>)}
        </div>
      </div>
    </article>
  );
}

export default function Rules() {
  const { t, rich } = useI18n();
  const { data: rules } = useLive<Rule[]>("/rules");  // rules only change when the sources are re-ingested, so this is fetched once per session
  const [q, setQ] = useState("");
  const [agency, setAgency] = useState("all");
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());

  const agencies = useMemo(() => {
    const m = new Map<string, number>();
    (rules ?? []).forEach((r) => m.set(r.agency, (m.get(r.agency) ?? 0) + 1));
    return [...m.entries()];
  }, [rules]);
  const shown = (rules ?? []).filter((r) => (agency === "all" || r.agency === agency)
    && (!q || `${r.product_label} ${r.agency} ${r.requirement} ${r.hs_prefixes.join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  const toggle = (id: string) => setOpenIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = shown.length > 0 && shown.every((r) => openIds.has(r.id));
  const verified = (rules ?? []).filter((r) => r.status === "verified").length;
  const codes = (rules ?? []).reduce((a, r) => a + r.hs_prefixes.length, 0);
  const stat = (label: string, value: string | number, hint?: string) => (
    <div className="glass" style={{ display: "grid", gap: 4 }}>
      <span className="label">{label}</span>
      <span className="mono" style={{ fontSize: 30, lineHeight: 1.1 }}>{value}</span>
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
    </div>
  );

  return (
    <>
      <Eyebrow>{t("Rules library")}</Eyebrow>
      <h1 className="title">{rich("Rules from *official* sources only")}</h1>
      <p className="meta">{t("Each rule quotes a passage fetched from PSW, PSQCA, PTA or DRAP, with its fetch date and SHA-256. Products outside this list get “cannot confirm — needs human review”.")}</p>

      {rules && (
        <section className="grid g2 mt" aria-label={t("Rules at a glance")}>
          <div className="grid g2" style={{ gap: 14 }}>
            {stat(t("Rules"), rules.length)}
            {stat(t("Verified"), verified, t("quote found in the official source"))}
            {stat(t("Agencies"), agencies.length)}
            {stat(t("HS codes"), codes)}
          </div>
          <div className="glass">
            <h2 className="h2">{t("Rules by agency")}</h2>
            <div style={{ marginTop: 16 }}>
              <Donut parts={agencies.map(([a, n]) => ({ label: a, value: n, color: colorOf(a) }))} />
            </div>
          </div>
        </section>)}

      <div className="row mt" style={{ gap: 10, flexWrap: "wrap" }}>
        <input aria-label={t("Search rules")} placeholder={t("Search product, agency or HS code")} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} />
        <div className="seg" role="group" aria-label={t("Filter by agency")}>
          <button aria-pressed={agency === "all"} onClick={() => setAgency("all")}>{t("All")}<span className="n">{rules?.length ?? "–"}</span></button>
          {agencies.map(([a, n]) => <button key={a} aria-pressed={agency === a} onClick={() => setAgency(a)}>{a}<span className="n">{n}</span></button>)}
        </div>
        <button type="button" className="btn sm" style={{ marginInlineStart: "auto" }} disabled={!shown.length}
          onClick={() => setOpenIds(allOpen ? new Set() : new Set(shown.map((r) => r.id)))}>{allOpen ? t("Collapse all") : t("Expand all")}</button>
      </div>

      {!rules ? <p className="muted mt">{t("Loading…")}</p> : shown.length === 0 ? <p className="empty mt">{t("No rules match.")}</p> : (
        <div className="grid mt" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 16, alignItems: "start" }}>
          {shown.map((r) => <RuleCard key={r.id} r={r} open={openIds.has(r.id)} onToggle={() => toggle(r.id)} />)}
        </div>)}
    </>
  );
}
