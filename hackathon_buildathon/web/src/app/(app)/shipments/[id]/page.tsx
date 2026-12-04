"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AgentActivity, type AgentEvent } from "@/components/AgentActivity";
import { VerdictText } from "@/components/VerdictText";
import { Eyebrow, IcoBox, Icon, Kpi, STATUS_COLOR, VerdictPill } from "@/components/ui";
import { api, ApiError, DOC_LABEL, OUTCOME_LABEL, TIER_LABEL, uploadDoc, type CaseDetail, type Doc, type Finding } from "@/lib/api";
import { useI18n } from "@/components/i18n";

type Audit = { id: string; action: string; actor_email: string | null; payload: Record<string, unknown>; at: string };
type Contact = { id: string; name: string; email: string | null; whatsapp: string | null };
type Msg = { id: string; language: string; body: string; status: string; value_diff_ok: boolean; fallback_template_used: boolean; recipient: Contact; whatsapp_link: string | null };
type Check = { items: { key: string; label: string; value: string | null; source_doc: string | null; status: string; note: string | null }[]; open_blockers: number };

const SLOTS = ["commercial_invoice", "packing_list", "bill_of_lading"] as const;
const TIER_ORDER = { blocker: 0, pk_specific: 1, warning: 2 } as const;
const KEY_FIELDS = ["consignee_name", "total_quantity", "net_weight", "gross_weight", "package_count", "total_value", "incoterm", "container_numbers"];

function field(docs: Doc[], key: string, order = ["bill_of_lading", "commercial_invoice", "packing_list"]) {
  for (const t of order) {
    const v = docs.find((d) => d.doc_type === t && !d.superseded)?.fields[key]?.value;
    if (v) return v;
  }
  return null;
}

export default function ShipmentReview() {
  const { id } = useParams<{ id: string }>();
  const { t, fmt, lang: uiLang } = useI18n();
  const [c, setC] = useState<CaseDetail | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  const [lang, setLang] = useState<"ur" | "en">(uiLang);  // verdict text language follows the interface language, and can still be flipped here
  useEffect(() => setLang(uiLang), [uiLang]);
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    const d = await api<CaseDetail>(`/cases/${id}`);
    setC(d);
    api<Audit[]>(`/cases/${id}/audit`).then(setAudit).catch(() => {});
    api<Msg[]>(`/cases/${id}/supplier-messages`).then(setMsgs).catch(() => {});
    api<Contact[]>("/supplier-contacts").then(setContacts).catch(() => {});
    api<Check>(`/cases/${id}/checklist`).then(setCheck).catch(() => setCheck(null));
  }, [id]);

  useEffect(() => { load().catch((e) => setToast(e.message)); }, [load]);
  useEffect(() => {
    const es = new EventSource(`/v1/cases/${id}/events`);
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as AgentEvent;
      setEvents((x) => [...x.slice(-300), e]);
      if ((e.stage === "verdict" && e.state === "done") || e.state === "failed" || (e.stage === "extraction" && e.state === "done")) load();
    };
    return () => es.close();
  }, [id, load]);
  useEffect(() => {  // shortcut: polling backs up SSE while processing; remove once SSE is proven behind every proxy
    if (c?.status !== "processing" || events.length > 0) return;  // live events are flowing, so no polling
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [c?.status, events.length, load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) setToast(ok); await load(); } catch (e) { setToast(e instanceof ApiError ? e.message : t("Something went wrong")); }
  };

  if (!c) return toast ? <p className="err" role="alert">{toast}</p> : <p className="muted">{t("Loading shipment…")}</p>;
  const docs = c.documents;
  const live = docs.filter((d) => !d.superseded);
  const open = c.findings.filter((f) => ["open", "reopened"].includes(f.status));
  const findings = [...c.findings].sort((a, b) => Number(!["open", "reopened"].includes(a.status)) - Number(!["open", "reopened"].includes(b.status)) || TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
  const confs = live.flatMap((d) => KEY_FIELDS.map((k) => d.fields[k]?.confidence).filter((x): x is number => typeof x === "number"));
  const avgConf = confs.length ? Math.round((confs.reduce((a, b) => a + b, 0) / confs.length) * 100) : null;
  const runsAsc = [...c.runs].reverse();
  const lastRun = c.runs[0];  // newest first
  const settled = {
    ok: !!c.verdict && lastRun?.status === "succeeded" && !!lastRun.finished_at
      && !live.some((d) => Date.parse(d.created_at) > Date.parse(lastRun.finished_at as string)),
    outcome: c.verdict ? (c.verdict.overridden_outcome ?? c.verdict.outcome) : null,
  };
  const verdict = c.verdict;
  const status = verdict?.overridden_outcome ?? verdict?.outcome ?? c.status;
  const container = field(docs, "container_numbers");
  const goods = field(docs, "goods_description", ["commercial_invoice", "packing_list", "bill_of_lading"]);

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-start" }}>
        <div style={{ maxWidth: 820 }}>
          <Eyebrow>{t("Shipment review")}</Eyebrow>
          <h1 className="title">{container ? <><span className="mono" style={{ fontSize: "0.62em" }}>{container}</span><br /></> : null}
            {goods ? <span className="it">{goods.length > 60 ? goods.slice(0, 60) + "…" : goods}</span> : c.title}</h1>
          <p className="meta">
            {[field(docs, "port_of_loading") && `${field(docs, "port_of_loading")} → ${field(docs, "port_of_discharge") ?? "?"}`,
              field(docs, "package_count") && t("{n} packages", { n: field(docs, "package_count") ?? "" }), field(docs, "incoterm"),
              `${c.importer_name} · NTN ${c.importer_ntn}`].filter(Boolean).join("  ·  ")}
          </p>
        </div>
        <div className="row" style={{ gap: 10, paddingTop: 30 }}>
          <VerdictPill status={status} />
          <button className="btn sm" onClick={() => run(() => api(`/cases/${id}/recheck`, { method: "POST" }), t("Re-check started"))}><Icon name="refresh" />{t("Re-check")}</button>
          {check && <a className="btn sm" href={`/v1/cases/${id}/checklist?format=html`} target="_blank" rel="noopener">{t("GD checklist")}</a>}
        </div>
      </header>

      <section className="grid g4 mt" aria-label={t("Shipment figures")}>
        <Kpi label="Blockers" value={open.filter((f) => f.tier === "blocker").length} series={runsAsc.map((r) => (r.diff?.still_open ?? 0) + (r.diff?.new ?? 0))} color={STATUS_COLOR.hold_risk} />
        <Kpi label="PK permits" value={open.filter((f) => f.tier === "pk_specific").length} series={runsAsc.map((r) => r.diff?.reopened ?? 0)} color={STATUS_COLOR.fix_first} />
        <Kpi label="Warnings" value={open.filter((f) => f.tier === "warning").length} series={runsAsc.map((r) => r.diff?.closed ?? 0)} color={STATUS_COLOR.fix_first} />
        <Kpi label="Read confidence" value={avgConf !== null ? `${avgConf}%` : "—"} series={confs} color={STATUS_COLOR.clear} />
      </section>

      <section className="mt">
        <div className="row between"><h2 className="h2">{t("Documents")}</h2><span className="label">{t("PDF · JPEG · PNG · WEBP · max 15 MB")}</span></div>
        <div className="grid g3" style={{ marginTop: 14 }}>
          {SLOTS.map((t) => <DocSlot key={t} type={t} doc={live.find((d) => d.doc_type === t)} caseId={id}
            onDone={(m) => run(async () => {}, m)} onError={setToast} />)}
        </div>
      </section>

      <AgentActivity events={events} docs={live} processing={c.status === "processing"} settled={settled} />

      <section className="glass mt rise">
        <div className="row between"><h2 className="h2">{t("Findings")}</h2><span className="label">{t("{o} open · {r} resolved", { o: open.length, r: c.findings.length - open.length })}</span></div>
        {c.findings.length === 0 ? <p className="empty">{live.length ? t("No findings yet — checks run once all three documents are read.") : t("Upload the three documents to start the check.")}</p> : (
          <table className="t" style={{ marginTop: 16 }}>
            <thead><tr><th style={{ width: "52%" }}>{t("Finding · conflicting values")}</th><th>{t("Rule")}</th><th>{t("Tier")}</th><th style={{ textAlign: "end" }}>{t("Status")}</th></tr></thead>
            <tbody>{findings.map((f) => <FindingRow key={f.id} f={f} onOverride={(to, reason) => run(() => api("/overrides", { method: "POST", json: { target_type: "finding", target_id: f.id, to_value: to, reason } }), t("Override recorded"))} />)}</tbody>
          </table>)}
      </section>

      <section className="grid g2 mt">
        <div className="glass rise">
          <div className="row between">
            <h2 className="h2">{t("Verdict")}</h2>
            <div className="seg" role="group" aria-label={t("Language")}>
              <button aria-pressed={lang === "ur"} onClick={() => setLang("ur")}>اردو</button>
              <button aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
            </div>
          </div>
          {!verdict ? <p className="empty">{t("The verdict appears after the documents are checked.")}</p> : <>
            <div className="row" style={{ marginTop: 14, gap: 8 }}>
              <span className={`chip`}><span className={`dot ${verdict.value_diff_ok ? "clear" : "blocker"}`} />{verdict.value_diff_ok ? t("Values verified") : t("Value check failed")}</span>
              <span className="chip">{verdict.fallback_template_used ? t("Template text") : verdict.model}</span>
              {verdict.overridden_outcome && <span className="chip">{t("Overridden from {x}", { x: t(OUTCOME_LABEL[verdict.outcome] ?? verdict.outcome) })}</span>}
            </div>
            <VerdictText text={lang === "ur" ? verdict.text_ur : verdict.text_en} lang={lang} />
            <VerdictOverride current={status} onSave={(to, reason) => run(() => api("/overrides", { method: "POST", json: { target_type: "verdict", target_id: verdict.id, to_value: to, reason } }), t("Verdict overridden"))} />
          </>}
        </div>
        <SupplierCard caseId={id} msgs={msgs} contacts={contacts} hasIssues={open.some((f) => f.rule_code.startsWith("XCHK."))} run={run} />
      </section>

      <section className="grid g2 mt">
        <div className="glass rise">
          <div className="row between"><h2 className="h2">{t("GD checklist")}</h2>{check && <span className="label">{t("{n} open blockers", { n: check.open_blockers })}</span>}</div>
          {!check ? <p className="empty">{t("Generated with the verdict.")}</p> : (
            <table className="t" style={{ marginTop: 14 }}><tbody>{check.items.map((i) => (
              <tr key={i.key}>
                <td className="label" style={{ width: "34%" }}>{i.label}</td>
                <td className="mono" style={{ fontSize: 13 }}><bdi>{i.value ?? "—"}</bdi>{i.note && <div className="muted" style={{ fontFamily: "var(--sans)", fontSize: 12 }}>{i.note}</div>}</td>
                <td style={{ textAlign: "end" }}><span className={`badge ${i.status === "ok" ? "clear" : i.status === "overridden" ? "overridden" : i.status === "missing" ? "blocker" : "warning"}`}>{t(i.status)}</span></td>
              </tr>))}</tbody></table>)}
        </div>
        <div className="glass rise">
          <h2 className="h2">{t("Activity")}</h2>
          {audit.length === 0 ? <p className="empty">{t("No activity yet.")}</p> : (
            <ul className="tl" style={{ marginTop: 18 }}>{[...audit].reverse().slice(0, 14).map((a) => (
              <li key={a.id}><span className={`dot ${a.action.startsWith("override") ? "warning" : a.action.startsWith("verdict") ? "clear" : "pk_specific"}`} />
                <span>{a.action.replace(/[._]/g, " ")}</span>{a.payload?.outcome ? <span className="muted"> · {String(a.payload.outcome)}</span> : null}
                {a.payload?.reason ? <div className="muted" style={{ fontSize: 13 }}>“{String(a.payload.reason)}”</div> : null}
                <time>{fmt(a.at)}{a.actor_email ? ` · ${a.actor_email}` : ""}</time></li>))}
            </ul>)}
        </div>
      </section>

      {toast && <div className="toast glass" role="status" onClick={() => setToast("")}>{toast}</div>}
    </>
  );
}

function DocSlot({ type, doc, caseId, onDone, onError }: { type: string; doc?: Doc; caseId: string; onDone: (m: string) => void; onError: (m: string) => void }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send(file?: File) {
    if (!file) return;
    setBusy(true);
    try { await uploadDoc(caseId, file, type, doc?.id); onDone(t("{x} received", { x: t(DOC_LABEL[type]) })); }
    catch (e) { onError(e instanceof ApiError ? e.message : t("Upload failed")); } finally { setBusy(false); }
  }
  const picker = <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => send(e.target.files?.[0])} />;
  if (!doc) return (
    <div className={`drop ${over ? "over" : ""}`} role="button" tabIndex={0} onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
      <IcoBox name="upload" /><p style={{ margin: "12px 0 4px", color: "var(--ivory)" }}>{t(DOC_LABEL[type])}</p>
      <p className="label" style={{ margin: 0 }}>{busy ? t("Uploading…") : t("Drop file or click")}</p>{picker}
    </div>);
  const fields = KEY_FIELDS.map((k) => [k, doc.fields[k]] as const).filter(([, v]) => v?.value);
  return (
    <div className="paper rise">
      <div className="row between"><span className="label">{t(DOC_LABEL[doc.doc_type] ?? DOC_LABEL[type])} · v{doc.version}</span><span className="label">{t(doc.status)}</span></div>
      <p style={{ margin: "6px 0 12px", fontFamily: "var(--serif)", fontSize: 15 }}><bdi>{doc.filename}</bdi></p>
      {doc.suspicious_instructions.length > 0 && <p style={{ color: "#8a2a1f", fontSize: 12.5, margin: "0 0 10px" }}>{t("Instruction-like text found and ignored")}</p>}
      <dl style={{ margin: 0, display: "grid", gap: 6 }}>
        {fields.slice(0, 6).map(([k, v]) => (
          <div key={k} className="row between" style={{ gap: 8, borderBottom: "1px solid rgba(14,15,17,0.08)", paddingBottom: 5 }}>
            <dt className="label">{t(k.replace(/_/g, " "))}</dt>
            <dd className="mono" style={{ margin: 0, fontSize: 12.5, textAlign: "end", color: v!.low_confidence ? "#a2400f" : undefined }}
              title={`confidence ${Math.round(v!.confidence * 100)}%`}><bdi>{v!.value}</bdi>{v!.low_confidence ? t(" · check") : ""}</dd>
          </div>))}
        {doc.status === "reading" || doc.status === "received" ? <p className="label" style={{ margin: 0 }}>{t("Reading document…")}</p> : null}
      </dl>
      <button className="btn sm" style={{ marginTop: 14, color: "#0e0f11", borderColor: "rgba(14,15,17,0.2)", background: "rgba(14,15,17,0.05)" }}
        onClick={() => input.current?.click()} disabled={busy}>{busy ? t("Uploading…") : t("Upload corrected version")}</button>{picker}
    </div>);
}

function FindingRow({ f, onOverride }: { f: Finding; onOverride: (to: string, reason: string) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const isOpen = ["open", "reopened"].includes(f.status);
  const dot = !isOpen ? f.status : f.tier;
  return (
    <tr style={{ opacity: isOpen ? 1 : 0.6 }}>
      <td>
        <div className="row" style={{ gap: 10, flexWrap: "nowrap", alignItems: "flex-start" }}>
          <span className={`dot ${dot}`} style={{ marginTop: 7, animation: isOpen && f.tier === "blocker" ? undefined : "none" }} aria-hidden="true" />
          <div>
            <div style={{ color: "var(--ivory)" }}>{f.title}</div>
            <div className="vals">{f.values.map((v, i) => (
              <div key={i} className={`val ${v.confidence != null && v.confidence < 0.8 ? "low" : ""}`}>
                <span className="label">{t(DOC_LABEL[v.doc_type] ?? v.doc_type)}</span>
                <b><bdi>{v.value ?? t("not stated")}{v.unit ? ` ${v.unit}` : ""}</bdi></b>
              </div>))}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>{f.suggested_fix}</div>
            {(f.needs_human_review || f.cannot_confirm) && <span className="chip" style={{ marginTop: 8 }}>{f.cannot_confirm ? t("Cannot confirm — needs human review") : t("Needs human review")}</span>}
          </div>
        </div>
      </td>
      <td>
        <div className="mono" style={{ fontSize: 12 }}>{f.rule_code}</div>
        {f.citations.map((c, i) => (
          <details key={i} className="cite" style={{ marginTop: 6 }}>
            <summary className="chip">{c.number ?? c.title.slice(0, 28)}{c.locator ? ` · ${c.locator}` : ""}</summary>
            <div className="quote">“{c.quote}”<div className="label" style={{ marginTop: 8 }}>
              <a href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>{c.effective_date ? ` · ${t("effective {d}", { d: c.effective_date })}` : ""} · {t("fetched {d}", { d: c.fetched_at.slice(0, 10) })} · sha256 {c.sha256.slice(0, 10)}</div></div>
          </details>))}
      </td>
      <td><span className={`badge ${f.tier}`}>{t(TIER_LABEL[f.tier])}</span></td>
      <td style={{ textAlign: "end" }}>
        <span className={`badge ${f.status === "closed" ? "closed" : f.status === "overridden" ? "overridden" : f.tier}`}>{t(f.status)}</span>
        {!editing && (isOpen || f.status === "overridden") && (
          <div><button className="btn sm" style={{ marginTop: 8 }} onClick={() => setEditing(true)}>{isOpen ? t("Override") : t("Reopen")}</button></div>)}
        {editing && (
          <form style={{ marginTop: 8, display: "grid", gap: 6, minWidth: 220 }} onSubmit={(e) => { e.preventDefault(); onOverride(isOpen ? "overridden" : "open", reason); setEditing(false); }}>
            <label className="sr" htmlFor={`r-${f.id}`} style={{ position: "absolute", left: -9999 }}>{t("Reason")}</label>
            <textarea id={`r-${f.id}`} rows={2} minLength={10} required placeholder={t("Reason (min 10 characters)")} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}><button type="button" className="btn sm" onClick={() => setEditing(false)}>{t("Cancel")}</button><button className="btn sm primary">{t("Save")}</button></div>
          </form>)}
      </td>
    </tr>);
}

function VerdictOverride({ current, onSave }: { current: string; onSave: (to: string, reason: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn sm" style={{ marginTop: 18 }} onClick={() => setOpen(true)}>{t("Override verdict")}</button>;
  return (
    <form className="tile" style={{ marginTop: 18, display: "grid", gap: 10 }} onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget); onSave(String(f.get("to")), String(f.get("reason"))); setOpen(false); }}>
      <label className="f"><span className="label">{t("New verdict")}</span><select name="to" defaultValue={current}><option value="clear">{t("Clear")}</option><option value="fix_first">{t("Fix first")}</option><option value="hold_risk">{t("Hold risk")}</option></select></label>
      <label className="f"><span className="label">{t("Reason")}</span><textarea name="reason" rows={2} minLength={10} required /></label>
      <div className="row" style={{ justifyContent: "flex-end" }}><button type="button" className="btn sm" onClick={() => setOpen(false)}>{t("Cancel")}</button><button className="btn sm primary">{t("Save override")}</button></div>
    </form>);
}

function SupplierCard({ caseId, msgs, contacts, hasIssues, run }: { caseId: string; msgs: Msg[]; contacts: Contact[]; hasIssues: boolean; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { t } = useI18n();
  const [lang, setLang] = useState<"en" | "zh">("en");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const m = msgs[0];
  const recipient = to || contacts[0]?.id || "";
  return (
    <div className="glass rise">
      <div className="row between">
        <h2 className="h2">{t("Supplier fix request")}</h2>
        <div className="seg" role="group" aria-label={t("Message language")}>
          <button aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
          <button aria-pressed={lang === "zh"} onClick={() => setLang("zh")}>中文</button>
        </div>
      </div>
      {contacts.length === 0 ? <p className="muted" style={{ marginTop: 14 }}>{t("Add the supplier on the {link} page first. Messages only go to allowlisted contacts.").split("{link}").flatMap((part, i, a) => i < a.length - 1 ? [part, <a key={i} href="/suppliers">{t("Suppliers")}</a>] : [part])}</p> : (
        <div className="row" style={{ marginTop: 14, flexWrap: "nowrap" }}>
          <select aria-label={t("Recipient")} value={recipient} onChange={(e) => setTo(e.target.value)}>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button className="btn primary" disabled={!hasIssues || busy || !recipient} onClick={async () => {
            setBusy(true); await run(() => api(`/cases/${caseId}/supplier-messages`, { method: "POST", json: { language: lang, recipient_id: recipient } }), t("Draft ready for approval")); setBusy(false); }}>
            <Icon name="send" />{busy ? t("Drafting…") : t("Draft")}</button>
        </div>)}
      {!hasIssues && <p className="muted" style={{ fontSize: 13 }}>{t("No open document issues for the supplier to fix.")}</p>}
      {m && <>
        <div className="row" style={{ margin: "16px 0 10px", gap: 8 }}>
          <span className="badge pk_specific">{t(m.status.replace("_", " "))}</span>
          <span className="chip"><span className={`dot ${m.value_diff_ok ? "clear" : "blocker"}`} />{m.value_diff_ok ? t("Values verified") : t("Value check failed")}</span>
          <span className="chip">{t("to {x}", { x: m.recipient.name })}</span>
        </div>
        <pre className="msg" lang={m.language === "zh" ? "zh" : "en"}>{m.body}</pre>
        <div className="row" style={{ marginTop: 14 }}>
          {m.status === "draft" && <button className="btn primary" onClick={() => run(() => api(`/cases/${caseId}/supplier-messages/${m.id}/approve`, { method: "POST" }), t("Approved"))}><Icon name="check" />{t("Approve")}</button>}
          {m.status === "approved" && <button className="btn primary" onClick={() => run(() => api(`/cases/${caseId}/supplier-messages/${m.id}/send`, { method: "POST" }), t("Sent"))}><Icon name="send" />{t("Send")}</button>}
          {m.whatsapp_link && <a className="btn sm" href={m.whatsapp_link} target="_blank" rel="noopener noreferrer">{t("Open in WhatsApp")}</a>}
          <button className="btn sm" onClick={() => navigator.clipboard.writeText(m.body)}>{t("Copy text")}</button>
        </div>
      </>}
    </div>);
}
