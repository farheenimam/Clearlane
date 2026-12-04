"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Eyebrow, Icon, VerdictPill } from "@/components/ui";
import { api, ApiError, type Case } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useI18n } from "@/components/i18n";

const FILTERS = { all: "All", action: "Needs action", clear: "Clear", progress: "In progress" } as const;
type Filter = keyof typeof FILTERS;
const GROUP: Record<Exclude<Filter, "all">, string[]> = {
  action: ["hold_risk", "fix_first", "needs_review", "failed"], clear: ["clear"], progress: ["processing", "awaiting_documents"],
};
const SORTS = { new: "Newest first", old: "Oldest first", blockers: "Most blockers" } as const;
type Sort = keyof typeof SORTS;

export default function Shipments() {
  const { t, fmt } = useI18n();
  const router = useRouter();
  const { data: list, error } = useLive<{ items: Case[] }>("/cases?limit=100");
  const cases = list?.items ?? null;
  const loadErr = error === "network" ? t("Can't reach the server. Check that the API is running.") : error;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("new");

  const count = (f: Filter) => (cases ?? []).filter((c) => f === "all" || GROUP[f].includes(c.status)).length;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (cases ?? []).filter((c) => (filter === "all" || GROUP[filter].includes(c.status))
      && (!needle || [c.title, c.importer_name, c.importer_ntn].some((s) => s.toLowerCase().includes(needle))));
    return list.sort((a, b) => sort === "blockers" ? (b.counts.blocker ?? 0) - (a.counts.blocker ?? 0)
      : (Date.parse(b.created_at) - Date.parse(a.created_at)) * (sort === "new" ? 1 : -1));
  }, [cases, q, filter, sort]);

  return (
    <>
      <div className="row between">
        <div><Eyebrow>{t("Shipments")}</Eyebrow><h1 className="title">{t("Shipments")}</h1>
          <p className="meta">{t("Each shipment holds one invoice, packing list and bill of lading, checked before the GD is filed.")}</p></div>
        {!open && <button className="btn primary" onClick={() => setOpen(true)}><span aria-hidden="true">+</span> {t("New shipment")}</button>}
      </div>

      {open && <NewShipment last={cases?.[0]} onClose={() => setOpen(false)} />}

      <div className="glass mt rise">
        <div className="toolbar">
          <label className="search"><Icon name="search" /><input type="search" placeholder={t("Search name, importer or NTN")} aria-label={t("Search shipments")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="seg" role="group" aria-label={t("Filter by status")}>
            {(Object.keys(FILTERS) as Filter[]).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(FILTERS[f])}<span className="n">{cases ? count(f) : "–"}</span></button>)}
          </div>
          <select className="sm" aria-label={t("Sort")} value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ marginInlineStart: "auto" }}>
            {(Object.keys(SORTS) as Sort[]).map((s) => <option key={s} value={s}>{t(SORTS[s])}</option>)}
          </select>
        </div>

        {loadErr ? <div className="empty"><p className="err">{loadErr}</p></div>
          : !cases ? (
            <table className="t" aria-busy="true" style={{ marginTop: 14 }}><tbody>{[0, 1, 2, 3].map((i) => (
              <tr key={i}><td><div className="skel" style={{ width: "60%" }} /><div className="skel" style={{ width: "35%", marginTop: 8 }} /></td>
                <td><div className="skel" style={{ width: 90 }} /></td><td><div className="skel" style={{ width: 70 }} /></td><td><div className="skel" style={{ width: 80 }} /></td></tr>))}
            </tbody></table>)
          : cases.length === 0 ? (
            <div className="empty"><p>{t("No shipments yet.")}</p><p>{t("Create one, then upload the invoice, packing list and bill of lading.")}</p>
              <button className="btn primary sm" onClick={() => setOpen(true)}>{t("Create your first shipment")}</button></div>)
          : rows.length === 0 ? (
            <div className="empty"><p>{t("No shipments match these filters.")}</p><button className="btn sm" onClick={() => { setQ(""); setFilter("all"); }}>{t("Clear filters")}</button></div>)
          : (
            <table className="t" style={{ marginTop: 14 }}>
              <thead><tr><th>{t("Shipment")}</th><th>{t("Status")}</th><th>{t("Open issues")}</th><th>{t("Created")}</th><th aria-label={t("Open")} /></tr></thead>
              <tbody>{rows.map((c) => (
                <tr key={c.id} className="click" onClick={() => router.push(`/shipments/${c.id}`)}>
                  <td><Link href={`/shipments/${c.id}`} className="ship-name" onClick={(e) => e.stopPropagation()}>{c.title}</Link>
                    <div className="muted" style={{ fontSize: 12.5 }}>{c.importer_name} · <span className="mono">NTN <bdi>{c.importer_ntn}</bdi></span></div></td>
                  <td><VerdictPill status={c.status} /></td>
                  <td><span className="issues">
                    <span className="badge blocker" title={t("Blockers")}>{t("{n} blk", { n: c.counts.blocker ?? 0 })}</span>
                    <span className="badge pk_specific" title={t("Pakistan permit checks")}>{t("{n} pk", { n: c.counts.pk_specific ?? 0 })}</span>
                    <span className="badge warning" title={t("Warnings")}>{t("{n} warn", { n: c.counts.warning ?? 0 })}</span>
                  </span></td>
                  <td className="mono muted" style={{ fontSize: 12.5 }}>{fmt(c.created_at)}</td>
                  <td style={{ textAlign: "end", color: "var(--ivory-3)" }}><span className="rowchev"><Icon name="chev" /></span></td>
                </tr>))}
              </tbody></table>)}
      </div>
    </>
  );
}

function NewShipment({ last, onClose }: { last?: Case; onClose: () => void }) {
  const { t } = useI18n();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const c = await api<Case>("/cases", { method: "POST", json: Object.fromEntries(new FormData(e.currentTarget)) });
      location.href = `/shipments/${c.id}`;
    } catch (x) { setErr(x instanceof ApiError ? x.message : t("Could not create the shipment. Check that the API is running.")); setBusy(false); }
  }
  return (
    <form className="glass rise mt newship" onSubmit={create} aria-labelledby="ns-title">
      <div className="row between"><h2 className="h2" id="ns-title">{t("New shipment")}</h2>
        <button type="button" className="btn sm" onClick={onClose} aria-label={t("Close")}><Icon name="x" /></button></div>
      <ol className="steps" aria-label={t("Steps")}>
        <li className="on" aria-current="step">{t("Shipment details")}</li><li>{t("Upload the 3 documents")}</li><li>{t("Agents check and give a verdict")}</li>
      </ol>
      <div className="grid ns-grid">
        <fieldset className="fs">
          <legend className="label">{t("Shipment")}</legend>
          <label className="f"><span>{t("Shipment name")}</span>
            <input name="title" required maxLength={160} placeholder={t("e.g. Electric kettles · Ningbo → Karachi")} autoFocus />
            <span className="hint">{t("Your own reference. Product and route work well.")}</span></label>
        </fieldset>
        <fieldset className="fs">
          <legend className="label">{t("Importer of record")}</legend>
          <label className="f"><span>{t("Importer name")}</span>
            <input name="importer_name" required minLength={2} maxLength={200} defaultValue={last?.importer_name} />
            <span className="hint">{t("Exactly as registered. It is checked against the consignee on the documents.")}</span></label>
          <label className="f"><span>{t("NTN")}</span>
            <input name="importer_ntn" required pattern="[0-9A-Za-z\-]{5,20}" defaultValue={last?.importer_ntn} className="mono" />
            <span className="hint">{t("5–20 letters, digits or dashes, e.g. 1234567-8.")}</span></label>
        </fieldset>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="form-foot">
        {last && <span className="hint" style={{ marginInlineEnd: "auto" }}>{t("Importer pre-filled from your latest shipment.")}</span>}
        <button type="button" className="btn" onClick={onClose}>{t("Cancel")}</button>
        <button className="btn primary" disabled={busy}>{busy ? t("Creating…") : t("Create and continue →")}</button>
      </div>
    </form>
  );
}
