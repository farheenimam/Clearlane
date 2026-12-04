"use client";
import Link from "next/link";
import { Donut, Eyebrow, Kpi, STATUS_COLOR } from "@/components/ui";
import { api, DOC_LABEL, fmtTime, type Doc } from "@/lib/api";
import { useLive } from "@/lib/live";

export default function Documents() {
  const { data } = useLive<{ items: (Doc & { case_id: string; case_title: string })[] }>("/documents?limit=100");
  const rows = data ? data.items : null;
  const live = (rows ?? []).filter((d) => !d.superseded);
  const avgOf = (d: Doc) => { const c = Object.values(d.fields).map((f) => f.confidence); return c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0; };
  const read = live.filter((d) => d.status === "extracted");
  const conf = read.length ? Math.round((read.reduce((a, d) => a + avgOf(d), 0) / read.length) * 100) : null;
  const toCheck = live.reduce((a, d) => a + Object.values(d.fields).filter((f) => f.value && f.low_confidence).length, 0);
  const problems = live.filter((d) => ["rejected", "failed"].includes(d.status)).length;
  const byType: Record<string, number> = {};
  live.forEach((d) => { byType[d.doc_type] = (byType[d.doc_type] ?? 0) + 1; });
  const palette = ["#8fb3ff", "#F07A2E", "#6FA582", "#C0392B", "#c9a7ff", "rgba(243,240,232,0.5)"];
  const parts = Object.entries(byType).map(([k, v], i) => ({ label: DOC_LABEL[k] ?? k, value: v, color: palette[i % palette.length] }));
  const chrono = [...live].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const open = async (c: string, d: string) => window.open((await api<{ url: string }>(`/cases/${c}/documents/${d}/file`)).url, "_blank", "noopener");
  return (
    <>
      <Eyebrow>Documents</Eyebrow>
      <h1 className="title">Documents</h1>
      <p className="meta">Everything your suppliers sent, with how confidently it was read.</p>
      {rows && rows.length > 0 && <>
        <section className="grid g4 mt" aria-label="Key figures">
          <Kpi label="Documents" value={live.length} series={chrono.map((_, i) => i + 1)} color="#8fb3ff" />
          <Kpi label="Avg read confidence" value={conf !== null ? `${conf}%` : "—"} series={read.map(avgOf)} color={STATUS_COLOR.clear} />
          <Kpi label="Fields to check" value={toCheck} series={read.map((d) => Object.values(d.fields).filter((f) => f.value && f.low_confidence).length)} color={STATUS_COLOR.fix_first} />
          <Kpi label="Rejected / failed" value={problems} series={chrono.map((d) => (["rejected", "failed"].includes(d.status) ? 1 : 0))} color={STATUS_COLOR.hold_risk} />
        </section>
        <div className="glass mt rise"><h2 className="h2">By document type</h2><div style={{ marginTop: 16 }}><Donut parts={parts} /></div></div>
      </>}
      <div className="glass mt rise">
        {!rows ? <p className="muted">Loading…</p> : rows.length === 0 ? <p className="empty">No documents uploaded yet.</p> : (
          <table className="t"><thead><tr><th>Document</th><th>Shipment</th><th>Read</th><th>Uploaded</th><th /></tr></thead>
            <tbody>{rows.map((d) => {
              const confs = Object.values(d.fields).map((f) => f.confidence);
              const low = Object.values(d.fields).filter((f) => f.value && f.low_confidence).length;
              return (
                <tr key={d.id} style={{ opacity: d.superseded ? 0.55 : 1 }}>
                  <td><div style={{ color: "var(--ivory)" }}>{DOC_LABEL[d.doc_type] ?? d.doc_type} <span className="mono muted">v{d.version}</span></div>
                    <div className="mono muted" style={{ fontSize: 12 }}>{d.filename}{d.superseded ? " · superseded" : ""}</div></td>
                  <td><Link href={`/shipments/${d.case_id}`} style={{ color: "var(--ivory-2)" }}>{d.case_title}</Link></td>
                  <td className="mono" style={{ fontSize: 13 }}>{d.status === "extracted" ? `${Math.round((confs.reduce((a, b) => a + b, 0) / Math.max(confs.length, 1)) * 100)}%${low ? ` · ${low} to check` : ""}` : d.status}</td>
                  <td className="mono muted">{fmtTime(d.created_at)}</td>
                  <td style={{ textAlign: "right" }}><button className="btn sm" onClick={() => open(d.case_id, d.id)}>Open</button></td>
                </tr>);
            })}</tbody></table>)}
      </div>
    </>
  );
}