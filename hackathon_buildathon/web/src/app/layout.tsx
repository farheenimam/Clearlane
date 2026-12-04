"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui";
import { LangSwitch, useI18n } from "@/lib/i18n";
import { api, LANDING_URL, type Case, type Me } from "@/lib/api";
import { useLive, useOrgEvents } from "@/lib/live";

const NAV = [
  ["/overview", "Overview", "overview"], ["/shipments", "Shipments", "ship"], ["/documents", "Documents", "doc"],
  ["/suppliers", "Suppliers", "supplier"], ["/rules", "Rules library", "rules"],
] as const;
const DECIDED = ["clear", "fix_first", "hold_risk"];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [mini, setMini] = useState(false);
  useEffect(() => { api<Me>("/auth/me").then(setMe).catch(() => {}); setMini(localStorage.getItem("side-mini") === "1"); }, []);
  // shared with Overview and Shipments: fetched once, refreshed only when a pipeline event or a write marks it stale
  useOrgEvents();
  const { data: list } = useLive<{ items: Case[] }>("/cases?limit=100");
  useLive("/documents?limit=100");  // prefetch so the Documents page opens instantly from cache
  const cases = list?.items ?? [];
  const toggle = () => { setMini(!mini); localStorage.setItem("side-mini", mini ? "0" : "1"); };
  const logout = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); location.href = "/login"; };

  const attention = cases.filter((c) => c.status === "hold_risk" || c.status === "fix_first").length;
  const decided = cases.filter((c) => DECIDED.includes(c.status));
  const clear = decided.filter((c) => c.status === "clear").length;
  const pct = decided.length ? clear / decided.length : 0;
  const initials = (me?.org_name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "·";

  return (
    <div className={`shell${mini ? " mini" : ""}`}>
      <aside className="side">
        <div className="brand">
          <Link href="/overview" className="brand-id" title="Clearlane">
            <span className="brand-mark"><span className="logo-mark" aria-hidden="true" /></span>
            <span className="brand-txt"><b>Clearlane</b><small>{t("Import cross-check")}</small></span>
          </Link>
          <button className="collapse" onClick={toggle} aria-label={mini ? t("Expand sidebar") : t("Collapse sidebar")} aria-expanded={!mini}><Icon name="chev" /></button>
        </div>
        <nav className="nav" aria-label={t("Main")}>
          {NAV.map(([href, label, icon]) => (
            <Link key={href} href={href} title={t(label)} aria-current={path.startsWith(href) ? "page" : undefined}>
              <Icon name={icon} /><span className="nl">{t(label)}</span>
              {href === "/shipments" && attention > 0 && <span className="nb" aria-label={t("{n} need attention", { n: attention })}>{attention}</span>}
            </Link>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="quota" title={decided.length ? t("{c} of {n} checked shipments clear", { c: clear, n: decided.length }) : t("No verdicts yet")}>
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
              <circle cx="20" cy="20" r="16" fill="none" stroke="var(--orange)" strokeOpacity={pct ? 1 : 0} strokeWidth="4" strokeLinecap="round"
                strokeDasharray={`${pct * 100.5} 100.5`} transform="rotate(-90 20 20)" />
              <text x="20" y="23.5" textAnchor="middle" fontSize="10" fill="var(--ivory)" fontFamily="var(--mono)">{Math.round(pct * 100)}%</text>
            </svg>
            <span className="qt"><b>{t("Cleared")}</b><small>{decided.length ? t("{c} of {n} checked", { c: clear, n: decided.length }) : t("No verdicts yet")}</small></span>
          </div>
          <LangSwitch />
          <div className="who" title={me?.email}>
            <span className="av" aria-hidden="true">{initials}</span>
            <span className="who-txt"><b>{me?.org_name ?? "…"}</b><small>{me ? me.role.replace("_", " ") : ""}</small></span>
            <button className="out" onClick={logout} aria-label={t("Sign out")} title={t("Sign out")}><Icon name="logout" /></button>
          </div>
          <a href={LANDING_URL} className="who" style={{ textDecoration: "none", color: "var(--ivory-2)", padding: "8px 10px" }} title={t("Back to Clearlane landing page")}>
            <span className="out" style={{ marginInlineStart: 0, width: 34, height: 24, color: "var(--ivory-2)" }} aria-hidden="true"><Icon name="home" /></span>
            <span className="who-txt"><b style={{ fontSize: 12.5, color: "var(--ivory-2)" }}>{t("Landing page")}</b></span>
          </a>
        </div>
      </aside>
      <main className="page">{children}</main>
    </div>
  );
}