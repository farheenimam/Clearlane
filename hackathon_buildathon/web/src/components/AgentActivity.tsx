"use client";
import { Icon } from "@/components/ui";
import { DOC_LABEL, OUTCOME_LABEL, type Doc } from "@/lib/api";
import { useI18n } from "@/components/i18n";

/** One row of the backend's SSE stream (/cases/{id}/events). Nothing here is simulated: every state comes from an event or a document status. */
export type AgentEvent = { stage: string; state: string; message: string | null; document_id?: string | null; run_id?: string | null; at: string };
type St = "idle" | "running" | "retrying" | "done" | "failed";
type Row = { st: St; at?: string; msg?: string | null };

const AGENTS = [
  { key: "intake", name: "Intake agent", kind: "Gemini", job: "identifies each document's type and language" },
  { key: "extraction", name: "Extraction agent", kind: "Gemini vision", job: "reads parties, goods, weights, values and containers, with confidence per field" },
  { key: "crosscheck", name: "Cross-check engine", kind: "Deterministic code", job: "compares the documents field by field for blockers and warnings" },
  { key: "compliance", name: "Compliance agent", kind: "Rules table + RAG", job: "matches PSQCA, PTA and DRAP permit rules and cites official text" },
  { key: "verdict", name: "Verdict agent", kind: "Code + Gemini", job: "decides the outcome and writes the value-checked Urdu summary" },
  { key: "checklist", name: "GD checklist", kind: "Pipeline", job: "pre-fills the checklist for the clearing agent" },
] as const;
type Key = (typeof AGENTS)[number]["key"];
const NAME = Object.fromEntries(AGENTS.map((a) => [a.key, a.name])) as Record<string, string>;
const ST_LABEL: Record<St, string> = { idle: "Waiting", running: "Running", retrying: "Retrying", done: "Done", failed: "Failed" };
const VERB: Record<string, string> = { reading: "started", checking: "started", retrying: "retrying", done: "finished", failed: "failed" };
const RUN_STAGES = ["crosscheck", "compliance", "verdict", "checklist"] as const;

const ms = (iso?: string) => (iso ? new Date(iso).getTime() : 0);
const evSt = (s: string): St => (s === "done" ? "done" : s === "failed" ? "failed" : s === "retrying" ? "retrying" : "running");
const pretty = (m: string, t: (s: string) => string) => m.replace(/\b(commercial_invoice|packing_list|bill_of_lading)\b/g, (k) => t(DOC_LABEL[k]));
const busy = (m?: string | null) => !!m && /503|circuit|overload|busy|unavailable|LLMError/i.test(m);

function combine(rows: Row[]): Row {
  const latest = (s: St) => rows.filter((r) => r.st === s).sort((a, b) => ms(b.at) - ms(a.at))[0];
  for (const s of ["running", "retrying", "failed"] as St[]) { const r = latest(s); if (r) return r; }
  return rows.length && rows.every((r) => r.st === "done") ? latest("done") : { st: "idle" };
}

/** Per-document state comes from the document's stored status (the source of truth); events add timestamps and messages. */
/** The saved outcome of the last finished run. Used when the live event stream delivered nothing, so a finished check never looks stuck. */
export type Settled = { ok: boolean; outcome: string | null };

function derive(events: AgentEvent[], docs: Doc[], processing: boolean, settled?: Settled) {
  const last = (list: AgentEvent[], stage: string) => [...list].reverse().find((e) => e.stage === stage);
  const perDoc = docs.map((d) => {
    const mine = events.filter((e) => e.document_id === d.id);
    const li = last(mine, "intake"), lx = last(mine, "extraction");
    const xStarted = !!lx && ms(lx.at) >= ms(li?.at);
    let intake: Row, extraction: Row;
    switch (d.status) {
      case "extracted": intake = { st: "done", at: li?.at }; extraction = { st: "done", at: lx?.at }; break;
      case "extraction_failed": intake = { st: "done", at: li?.at }; extraction = { st: "failed", at: lx?.at, msg: lx?.message }; break;
      case "rejected": intake = { st: "failed", at: li?.at, msg: li?.message }; extraction = { st: "idle" }; break;
      default: // received / reading
        intake = xStarted ? { st: "done", at: li?.at } : { st: li ? "running" : "idle", at: li?.at };
        extraction = xStarted ? { st: evSt(lx!.state) === "done" ? "running" : evSt(lx!.state), at: lx!.at, msg: lx!.message } : { st: "idle" };
    }
    return { doc: d, intake, extraction };
  });

  const docAt = Math.max(0, ...events.filter((e) => e.document_id && docs.some((d) => d.id === e.document_id)).map((e) => ms(e.at)));
  const runEvents = events.filter((e) => e.run_id);
  const runId = runEvents[runEvents.length - 1]?.run_id;
  let run = runEvents.filter((e) => e.run_id === runId);
  if (run.length && docAt > ms(run[0].at)) run = []; // documents changed after this run, so its results are stale
  const verdictDone = last(run, "verdict")?.state === "done";
  const stages = { intake: combine(perDoc.map((p) => p.intake)), extraction: combine(perDoc.map((p) => p.extraction)) } as Record<Key, Row>;
  RUN_STAGES.forEach((s, i) => {
    const e = last(run, s);
    const later = RUN_STAGES.slice(i + 1).some((n) => last(run, n));
    stages[s] = !e ? { st: "idle" } : e.state === "failed" ? { st: "failed", at: e.at, msg: e.message }
      : e.state === "done" || later || verdictDone ? { st: "done", at: e.at, msg: e.message } : { st: processing ? "running" : "idle", at: e.at };
  });
  if (!run.length && !processing && settled?.ok) {  // no live events, but the saved verdict proves the run finished
    RUN_STAGES.forEach((s) => { if (stages[s].st === "idle") stages[s] = { st: "done", msg: s === "verdict" ? settled.outcome : null }; });
  }
  return { stages, perDoc };
}

export function AgentActivity({ events, docs, processing, settled }: { events: AgentEvent[]; docs: Doc[]; processing: boolean; settled?: Settled }) {
  const { t, clock } = useI18n();
  const { stages, perDoc } = derive(events, docs, processing, settled);
  const failed = AGENTS.find((a) => stages[a.key].st === "failed");
  const active = AGENTS.find((a) => ["running", "retrying"].includes(stages[a.key].st));
  const done = AGENTS.filter((a) => stages[a.key].st === "done").length;
  const missing = 3 - docs.length;
  const [tone, summary] = active
    ? ["run", stages[active.key].st === "retrying" ? t("{x} is retrying: the AI model is busy", { x: t(active.name) }) : t("{x} is working…", { x: t(active.name) })]
    : failed
      ? ["fail", busy(stages[failed.key].msg) ? t("{x} stopped: the AI model was busy. Upload that document again to retry.", { x: t(failed.name) })
        : stages[failed.key].msg ? t("{x} stopped: {m}", { x: t(failed.name), m: stages[failed.key].msg! }) : t("{x} stopped.", { x: t(failed.name) })]
      : done === AGENTS.length
        ? ["ok", t("All agents finished · verdict: {x}", { x: t(OUTCOME_LABEL[stages.verdict.msg ?? ""] ?? stages.verdict.msg ?? "") })]
        : missing > 0 ? ["", t(missing > 1 ? "Waiting for {n} more documents. Agents start once all three are uploaded." : "Waiting for {n} more document. Agents start once all three are uploaded.", { n: missing })] : ["", t("Waiting to start.")];

  return (
    <section className="glass agents mt" aria-label={t("AI agent activity")}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div><h2 className="h2">{t("Agent activity")}</h2><p className={`ag-sum ${tone}`} role="status" aria-live="polite">{summary}</p></div>
        <div className="ag-prog">
          <span className="label">{t("{d} / {n} done", { d: done, n: AGENTS.length })}</span>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={AGENTS.length} aria-valuenow={done}><i className={active ? "live" : ""} style={{ width: `${(done / AGENTS.length) * 100}%` }} /></div>
        </div>
      </div>
      <div className="ag-grid">
        <ol className="pipe">
          {AGENTS.map((a) => {
            const r = stages[a.key];
            return (
              <li key={a.key} className={`ag ${r.st}`}>
                <span className="node" aria-hidden="true">{r.st === "done" ? <Icon name="check" /> : r.st === "failed" ? <Icon name="x" /> : r.st === "idle" ? null : <i className="spin" />}</span>
                <div className="ag-body">
                  <div className="row between" style={{ gap: 8 }}><b>{t(a.name)}</b><span className={`st ${r.st}`}>{t(ST_LABEL[r.st])}{r.at && r.st !== "idle" ? ` · ${clock(r.at)}` : ""}</span></div>
                  <small>{t(a.kind)} · {t(a.job)}</small>
                  {(a.key === "intake" || a.key === "extraction") && perDoc.length > 0 && (
                    <ul className="ag-docs">{perDoc.map((p) => (
                      <li key={p.doc.id}><span className={`st-dot ${p[a.key].st}`} />{DOC_LABEL[p.doc.doc_type] ? t(DOC_LABEL[p.doc.doc_type]) : p.doc.filename}<span className="muted">{t(ST_LABEL[p[a.key].st]).toLowerCase()}</span></li>))}
                    </ul>)}
                </div>
              </li>);
          })}
        </ol>
        <div className="ag-log">
          <div className="row between"><span className="label">{t("Live log")}</span><span className="label">{t("{n} events", { n: events.length })}</span></div>
          {events.length === 0 ? <p className="muted" style={{ fontSize: 13, margin: "12px 0 0" }}>{settled?.ok ? t("Showing the saved result of the last check. No live events arrived.") : t("No agent events yet.")}</p> : (
            <ul>{[...events].reverse().slice(0, 80).map((e) => {
              const d = e.document_id ? docs.find((x) => x.id === e.document_id) : undefined;
              const msg = e.stage === "verdict" && e.state === "done" ? (OUTCOME_LABEL[e.message ?? ""] ? t(OUTCOME_LABEL[e.message ?? ""]) : e.message) : e.message;
              return (
                <li key={`${e.at}${e.stage}${e.state}${e.document_id ?? ""}`}>
                  <time>{clock(e.at)}</time><span className={`st-dot ${evSt(e.state)}`} />
                  <span><b>{NAME[e.stage] ? t(NAME[e.stage]) : e.stage}</b> {t(VERB[e.state] ?? e.state)}
                    {e.document_id && <span className="muted"> · {d ? (DOC_LABEL[d.doc_type] ? t(DOC_LABEL[d.doc_type]) : d.filename) : t("earlier version")}</span>}
                    {msg && <span className="muted"> · {pretty(msg, t)}</span>}</span>
                </li>);
            })}</ul>)}
        </div>
      </div>
    </section>
  );
}
