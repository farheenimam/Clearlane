"use client";
import Link from "next/link";
import { Donut, Eyebrow, Kpi, STATUS_COLOR, VerdictPill } from "@/components/ui";
import { LuxAreaChart } from "@/components/lux-charts";
import { type Case } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useI18n } from "@/components/i18n";

type RunM = { run_id: string; case_id: string; trigger: string; status: string; total_ms: number; total_cost_usd: number };

export default function Overview() {
  const { t, fmt } = useI18n();
  const { data: list, error } = useLive<{ items: Case[] }>("/cases?limit=100");
  const { data: runData } = useLive<RunM[]>("/metrics/runs?limit=60");
  const cases = list?.items ?? null;
  const runs = runData ?? [];
  const err = !!error;
  if (!cases) return err ? <p className="err" role="alert">{t("Can't reach the server. Check that the API is running, then refresh.")}</p> : <p className="muted">{t("Loading…")}</p>;

  const chrono = [...cases].reverse();
  const blockers = cases.reduce((a, c) => a + (c.counts.blocker ?? 0), 0);
  const decided = cases.filter((c) => ["clear", "fix_first", "hold_risk"].includes(c.status));
  const clearN = decided.filter((c) => c.status === "clear").length;
  const okRuns = [...runs].reverse().filter((r) => r.status === "succeeded");
  const secs = okRuns.map((r) => Math.round(r.total_ms / 100) / 10);
  const median = secs.length ? [...secs].sort((a, b) => a - b)[Math.floor(secs.length / 2)] : null;
  const title = (id: string) => cases.find((c) => c.id === id)?.title ?? t("Shipment");

  // KPI series chosen so each one has a shape (a plain 1..n count would be a straight diagonal)
  const perDay = Object.values(chrono.reduce<Record<string, number>>((m, c) => { const d = c.created_at.slice(0, 10); m[d] = (m[d] ?? 0) + 1; return m; }, {}));
  let seen = 0, wins = 0;
  const runningClear = chrono.filter((c) => ["clear", "fix_first", "hold_risk"].includes(c.status)).map((c) => { seen++; if (c.status === "clear") wins++; return Math.round((wins / seen) * 100); });

  const n = cases.length;
  const meta = n
    ? [t(n === 1 ? "{n} shipment" : "{n} shipments", { n }), t(blockers === 1 ? "{n} open blocker" : "{n} open blockers", { n: blockers }), t("every document checked before the GD is filed")].join(" · ")
    : t("No shipments yet. Create one to see your numbers here.");

  return (
    <>
      <Eyebrow>{t("Overview")}</Eyebrow>
      <h1 className="title">{t("Overview")}</h1>
      <p className="meta">{meta}</p>

      <section className="grid g4 mt" aria-label={t("Key figures")}>
        <Kpi label="Shipments" value={n} series={perDay} color="#8fb3ff" />
        <Kpi label="Open blockers" value={blockers} series={chrono.map((c) => c.counts.blocker ?? 0)} color={STATUS_COLOR.hold_risk} />
        <Kpi label="Clear rate" value={decided.length ? `${Math.round((clearN / decided.length) * 100)}%` : "—"} series={runningClear} color={STATUS_COLOR.clear} />
        <Kpi label="Median check time" value={median !== null ? `${median}s` : "—"} series={secs} color={STATUS_COLOR.fix_first} />
      </section>

      <section className="grid g2 mt">
        <div className="glass rise">
          <div className="row between"><h2 className="h2">{t("Check time per run")}</h2><span className="label">{t("seconds · upload → verdict")}</span></div>
          <div style={{ marginTop: 14 }}>
            {secs.length < 2 ? <p className="empty">{t("Not enough runs yet to chart.")}</p> : (
              <LuxAreaChart color="#ff9f62" height={240} unit={t("seconds")} format={(v) => v.toFixed(1)}
                refLine={median !== null ? { value: median, label: `${t("median")} ${median}` } : undefined}
                data={okRuns.map((r, i) => ({ label: `#${i + 1}`, value: secs[i], tip: `${title(r.case_id)} · ${t(r.trigger === "recheck" ? "re-check" : r.trigger)} · $${r.total_cost_usd.toFixed(4)}` }))} />)}
          </div>
        </div>
        <div className="glass rise">
          <h2 className="h2">{t("Verdicts")}</h2>
          <div style={{ marginTop: 20 }}>
            <Donut parts={[
              { label: "Clear", value: clearN, color: STATUS_COLOR.clear },
              { label: "Fix first", value: decided.filter((c) => c.status === "fix_first").length, color: STATUS_COLOR.fix_first },
              { label: "Hold risk", value: decided.filter((c) => c.status === "hold_risk").length, color: STATUS_COLOR.hold_risk },
            ]} />
          </div>
        </div>
      </section>

      <section className="grid g2 mt">
        <div className="glass rise">
          <div className="row between"><h2 className="h2">{t("Recent shipments")}</h2><Link href="/shipments" className="btn sm">{t("All shipments")}</Link></div>
          {cases.length === 0 ? <p className="empty">{t("Nothing here yet.")}</p> : (
            <table className="t" style={{ marginTop: 14 }}><tbody>
              {cases.slice(0, 6).map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/shipments/${c.id}`} style={{ color: "var(--ivory)" }}>{c.title}</Link><div className="muted mono" style={{ fontSize: 12 }}>{c.importer_name}</div></td>
                  <td className="mono muted">{fmt(c.created_at)}</td>
                  <td style={{ textAlign: "end" }}><VerdictPill status={c.status} /></td>
                </tr>))}
            </tbody></table>)}
        </div>
        <div className="glass rise">
          <h2 className="h2">{t("Activity")}</h2>
          {runs.length === 0 ? <p className="empty">{t("No checks have run yet.")}</p> : (
            <ul className="tl" style={{ marginTop: 18 }}>
              {runs.slice(0, 8).map((r) => (
                <li key={r.run_id}>
                  <span className={`dot ${r.status === "succeeded" ? "clear" : r.status === "failed" ? "blocker" : "warning"}`} />
                  <Link href={`/shipments/${r.case_id}`} style={{ color: "var(--ivory)" }}>{title(r.case_id)}</Link>
                  <span className="muted"> · {t(r.trigger === "recheck" ? "re-check" : r.trigger)} {t(r.status)}</span>
                  <time className="mono">{(r.total_ms / 1000).toFixed(1)}s · ${r.total_cost_usd.toFixed(4)}</time>
                </li>))}
            </ul>)}
        </div>
      </section>
    </>
  );
}
