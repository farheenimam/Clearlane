"use client";
import { TIER_LABEL, type Tier } from "@/lib/api";
import { useI18n } from "@/components/i18n";

/** The verdict arrives as plain text: a headline, then numbered "[tier] title / a: x | b: y / Fix: ..." blocks.
 *  This reads that shape and lays it out as cards. Anything it cannot read is shown as it came, line by line. */
type Item = { n: string; tier: string; title: string; source: string | null; values: { k: string; v: string }[]; fix: string | null; notes: string[] };

const TIER_COLOR: Record<string, string> = { blocker: "#f0a69d", warning: "#ff9f62", pk_specific: "#f3f0e8" };

function parse(text: string): { head: string[]; items: Item[] } {
  const head: string[] = [], items: Item[] = [];
  let cur: Item | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    const m = l.match(/^(\d+)[.)]\s*\[([a-z_]+)\]\s*(.+)$/i);
    if (m) {
      const src = m[3].match(/\[source:\s*([^\]]+)\]/i);
      cur = { n: m[1], tier: m[2].toLowerCase(), title: m[3].replace(/\s*\[source:[^\]]+\]/i, "").trim(), source: src ? src[1].trim() : null, values: [], fix: null, notes: [] };
      items.push(cur);
    } else if (!cur) head.push(l);
    else if (/^fix\s*:/i.test(l)) cur.fix = l.replace(/^fix\s*:\s*/i, "");
    else if (l.includes("|") || /^[^:]{1,30}:\s*\S/.test(l) && !cur.values.length && l.length < 90) {
      l.split("|").forEach((part) => { const i = part.indexOf(":"); if (i > 0) cur!.values.push({ k: part.slice(0, i).trim(), v: part.slice(i + 1).trim() }); });
    } else cur.notes.push(l);
  }
  return { head, items };
}

export function VerdictText({ text, lang }: { text: string; lang: "ur" | "en" }) {
  const { t } = useI18n();
  const { head, items } = parse(text ?? "");
  const rtl = lang === "ur";
  if (!items.length) {
    return <div className={rtl ? "urdu" : ""} lang={lang} dir={rtl ? "rtl" : "ltr"} style={{ marginTop: 16, whiteSpace: "pre-line" }}>{text}</div>;
  }
  const [lead, ...rest] = head;
  const split = lead?.indexOf(":") ?? -1;
  return (
    <div className={rtl ? "urdu" : ""} lang={lang} dir={rtl ? "rtl" : "ltr"} style={{ marginTop: 16, display: "grid", gap: 12 }}>
      {lead && (
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: 12, background: "rgba(255,255,255,.05)", borderInlineStart: "3px solid var(--orange)", lineHeight: 1.55 }}>
          {split > 0 ? <><b>{lead.slice(0, split)}</b>{lead.slice(split)}</> : lead}
        </p>)}
      {rest.map((l, i) => <p key={i} className="muted" style={{ margin: 0 }}>{l}</p>)}
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {items.map((it) => (
          <li key={it.n} style={{ display: "grid", gap: 8, padding: "12px 14px", borderRadius: 14, background: "rgba(255,255,255,.035)", border: "1px solid var(--line)" }}>
            <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
              <span className="mono" style={{ flex: "none", width: 22, height: 22, borderRadius: 7, display: "grid", placeItems: "center", fontSize: 12, background: "rgba(255,255,255,.08)" }}>{it.n}</span>
              <b style={{ flex: 1, fontWeight: 600, lineHeight: 1.4 }}>{it.title}</b>
              <span className={`badge ${it.tier}`} style={{ color: TIER_COLOR[it.tier] }}>{t(TIER_LABEL[it.tier as Tier] ?? it.tier)}</span>
            </div>
            {it.values.length > 0 && (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {it.values.map((v, i) => (
                  <span key={i} style={{ display: "contents" }}>
                    {i > 0 && <span className="muted mono" style={{ fontSize: 11 }}>{t("vs")}</span>}
                    <span style={{ padding: "6px 10px", borderRadius: 9, background: "rgba(0,0,0,.35)", border: "1px solid var(--line)", minWidth: 0 }}>
                      <span className="label" style={{ display: "block" }}>{v.k}</span>
                      <span className="mono" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{v.v}</span>
                    </span>
                  </span>))}
              </div>)}
            {it.notes.map((n, i) => <p key={i} className="muted" style={{ margin: 0, fontSize: 13 }}>{n}</p>)}
            {it.fix && (
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--ivory-2)", lineHeight: 1.55 }}>
                <b style={{ color: "var(--orange-l)" }}>{t("Fix")}</b> · {it.fix}
              </p>)}
            {it.source && <span className="chip" style={{ justifySelf: "start" }}>{it.source}</span>}
          </li>))}
      </ol>
    </div>
  );
}
