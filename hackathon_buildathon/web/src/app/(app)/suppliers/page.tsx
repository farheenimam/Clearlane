"use client";
import { useState } from "react";
import { Donut, Eyebrow, IcoBox, Kpi, STATUS_COLOR } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useLive } from "@/lib/live";

type Contact = { id: string; name: string; email: string | null; whatsapp: string | null; allowlisted: boolean };

export default function Suppliers() {
  const { data: list } = useLive<Contact[]>("/supplier-contacts");  // cached; a successful add refreshes it
  const [err, setErr] = useState("");
  const all = list ?? [];
  const both = all.filter((c) => c.email && c.whatsapp).length;
  const emailOnly = all.filter((c) => c.email && !c.whatsapp).length;
  const waOnly = all.filter((c) => !c.email && c.whatsapp).length;
  const none = all.length - both - emailOnly - waOnly;
  const run = (f: (c: Contact) => boolean) => all.map((_, i) => all.slice(0, i + 1).filter(f).length);
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    try {
      await api("/supplier-contacts", { method: "POST", json: { name: f.name, email: f.email || null, whatsapp: f.whatsapp || null } });
      form.reset(); setErr("");
    } catch (x) { setErr(x instanceof ApiError ? x.message : "Could not add supplier"); }
  }
  return (
    <>
      <Eyebrow>Suppliers</Eyebrow>
      <h1 className="title">Allowlisted <span className="it">suppliers</span></h1>
      <p className="meta">Fix requests can only be sent to contacts on this list, and only after you approve each message.</p>
      <form className="glass mt grid g4 rise" onSubmit={add} style={{ alignItems: "end" }}>
        <label className="f"><span className="label">Supplier name</span><input name="name" required maxLength={160} /></label>
        <label className="f"><span className="label">Email</span><input name="email" type="email" /></label>
        <label className="f"><span className="label">WhatsApp (+country code)</span><input name="whatsapp" pattern="\+[1-9][0-9]{7,14}" placeholder="+86…" /></label>
        <button className="btn primary">Add to allowlist</button>
        {err && <p className="err" role="alert">{err}</p>}
      </form>
      {all.length > 0 && (
        <section className="grid g2 mt">
          <div className="grid g3" aria-label="Key figures" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <Kpi label="Suppliers" value={all.length} series={all.map((_, i) => i + 1)} color="#8fb3ff" />
            <Kpi label="With email" value={all.filter((c) => c.email).length} series={run((c) => !!c.email)} color={STATUS_COLOR.clear} />
            <Kpi label="With WhatsApp" value={all.filter((c) => c.whatsapp).length} series={run((c) => !!c.whatsapp)} color={STATUS_COLOR.fix_first} />
          </div>
          <div className="glass rise"><h2 className="h2">Contact channels</h2><div style={{ marginTop: 16 }}>
            <Donut parts={[{ label: "Email + WhatsApp", value: both, color: STATUS_COLOR.clear }, { label: "Email only", value: emailOnly, color: "#8fb3ff" },
              { label: "WhatsApp only", value: waOnly, color: STATUS_COLOR.fix_first }, { label: "No contact", value: none, color: STATUS_COLOR.neutral }]} /></div></div>
        </section>)}
      <div className="grid g3 mt">
        {list?.length === 0 && <p className="empty">No suppliers yet.</p>}
        {list?.map((c) => (
          <div key={c.id} className="glass lift rise">
            <div className="row"><IcoBox name="supplier" /><div><div style={{ fontFamily: "var(--serif)", fontSize: 19 }}>{c.name}</div>
              <span className="label">{c.allowlisted ? "Allowlisted" : "Blocked"}</span></div></div>
            <hr className="hair" />
            <div className="mono" style={{ fontSize: 13 }}>{c.email ?? "—"}</div>
            <div className="mono muted" style={{ fontSize: 13 }}>{c.whatsapp ?? "—"}</div>
          </div>))}
      </div>
    </>
  );
}