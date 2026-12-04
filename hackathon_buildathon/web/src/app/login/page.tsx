"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, ApiError, LANDING_URL, type Me } from "@/lib/api";
import { LangSwitch, useI18n } from "@/components/i18n";

const MIN_PW = 8;

type Strength = { score: number; label: string; color: string; checks: { ok: boolean; text: string }[] };

function checkPassword(pw: string): Strength {
  const checks = [
    { ok: pw.length >= MIN_PW, text: `At least ${MIN_PW} characters` },
    { ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw), text: "Upper and lower case letters" },
    { ok: /\d/.test(pw), text: "A number" },
    { ok: /[^A-Za-z0-9]/.test(pw), text: "A symbol (e.g. ! @ #)" },
  ];
  if (!pw) return { score: 0, label: "", color: "transparent", checks };
  if (pw.length < MIN_PW) return { score: 1, label: "Too short", color: "#f0a69d", checks };
  const extra = checks.slice(1).filter((c) => c.ok).length + (pw.length >= 12 ? 1 : 0);
  if (extra <= 1) return { score: 2, label: "Weak", color: "#f0a69d", checks };
  if (extra <= 3) return { score: 3, label: "Medium", color: "#e8c36a", checks };
  return { score: 4, label: "Strong", color: "#7fd4a0", checks };
}

function PasswordMeter({ pw }: { pw: string }) {
  const { t } = useI18n();
  const s = checkPassword(pw);
  return (
    <div aria-live="polite" style={{ marginTop: 8 }}>
      <div style={{ display: "flex", gap: 4 }}>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= s.score ? s.color : "rgba(255,255,255,.12)", transition: "background .2s" }} />
        ))}
      </div>
      {s.label && <p style={{ margin: "6px 0 0", fontSize: 12.5, fontWeight: 600, color: s.color }}>{t(s.label)}</p>}
      <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", fontSize: 12, display: "grid", gap: 2 }}>
        {s.checks.map((c) => (
          <li key={c.text} style={{ color: c.ok ? "#7fd4a0" : "var(--ivory-2)" }}>{c.ok ? "✓" : "○"} {t(c.text)}</li>
        ))}
      </ul>
    </div>
  );
}

function LoginForm() {
  const { t, rich } = useI18n();
  const params = useSearchParams();
  const initialMode = params.get("mode") === "register" ? "register" : "login";
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState("");

  useEffect(() => {
    setMode(params.get("mode") === "register" ? "register" : "login");
    setErr(""); setPw("");
  }, [params]);

  useEffect(() => {
    if (document.cookie.split("; ").some((c) => c.startsWith("csrf="))) {
      api<Me>("/auth/me").then(setMe).catch(() => {});
    }
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setErr("");
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/register",
        { method: "POST", json: mode === "login" ? { email: f.email, password: f.password } : { ...f, role: f.role || "importer" } });
      location.href = "/overview";
    } catch (x) { setErr(x instanceof ApiError ? x.message : t("Something went wrong")); } finally { setBusy(false); }
  }

  return (
    <main style={{ position: "relative", zIndex: 1, minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div className="glass rise" style={{ width: "100%", maxWidth: 440, padding: 36, borderRadius: 30 }}>
        <a href={LANDING_URL} className="logo" style={{ padding: 0, textDecoration: "none", display: "inline-flex" }} title={t("Back to Clearlane home")}>
          <span className="logo-mark" aria-hidden="true" />Clearlane
        </a>
        <h1 className="title" style={{ fontSize: 38 }}>{mode === "login" ? rich("Welcome *back*") : rich("Open an *account*")}</h1>
        <p className="meta">{t("Check supplier documents before the Goods Declaration is filed.")}</p>
        {me && (
          <div className="tile row between" style={{ marginTop: 18, padding: "10px 14px", gap: 10 }}>
            <span style={{ fontSize: 12.5, color: "var(--ivory-2)" }}>{t("Signed in as")} <b style={{ color: "var(--ivory)" }}><bdi>{me.email}</bdi></b></span>
            <Link href="/overview" className="btn sm primary">{t("Dashboard →")}</Link>
          </div>
        )}
        <form onSubmit={submit} className="stack" style={{ marginTop: 22 }}>
          {mode === "register" && <>
            <label className="f"><span className="label">{t("Company")}</span><input name="org_name" required minLength={2} autoComplete="organization" /></label>
            <label className="f"><span className="label">{t("Role")}</span>
              <select name="role" defaultValue="importer"><option value="importer">{t("Importer")}</option><option value="clearing_agent">{t("Clearing agent")}</option></select></label>
          </>}
          <label className="f"><span className="label">{t("Email")}</span><input name="email" type="email" required autoComplete="email" /></label>
          <label className="f"><span className="label">{t("Password")}</span>
            <input name="password" type="password" required minLength={mode === "register" ? MIN_PW : 1} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            {mode === "register" && <PasswordMeter pw={pw} />}</label>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy} style={{ justifyContent: "center" }}>{busy ? t("Please wait…") : mode === "login" ? t("Sign in") : t("Create account")}</button>
        </form>
        <hr className="hair" />
        <div className="row between" style={{ gap: 10 }}>
          <button type="button" className="btn sm" onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); setPw(""); }}>
            {mode === "login" ? t("New here? Create an account") : t("Have an account? Sign in")}
          </button>
          <span className="row" style={{ gap: 10 }}><LangSwitch compact /><a href={LANDING_URL} className="muted" style={{ fontSize: 12.5 }}>{t("← Home")}</a></span>
        </div>
      </div>
    </main>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<main style={{ position: "relative", zIndex: 1, minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}><p className="muted">…</p></main>}>
      <LoginForm />
    </Suspense>
  );
}