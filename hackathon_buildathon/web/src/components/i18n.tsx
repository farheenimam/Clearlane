"use client";
import { Fragment, useSyncExternalStore, type ReactNode } from "react";

export type Lang = "en" | "ur";
const KEY = "clearlane_lang";

// Add Urdu translations here as "English text": "اردو". Missing keys fall back to English.
const UR: Record<string, string> = {
  Email: "ای میل",
  Password: "پاسورڈ",
  "Sign in": "سائن ان",
  "Create account": "اکاؤنٹ بنائیں",
  Company: "کمپنی",
  Role: "کردار",
  Overview: "جائزہ",
};

let lang: Lang = "en";
let ready = false;
const subs = new Set<() => void>();

function init() {
  if (ready || typeof window === "undefined") return;
  ready = true;
  try { if (localStorage.getItem(KEY) === "ur") lang = "ur"; } catch {}
}
function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = l;
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  init();
  subs.add(f);
  queueMicrotask(f); // pick up the saved language after hydration
  return () => { subs.delete(f); };
}

type Vars = Record<string, string | number>;
type When = string | number | Date | null | undefined;

export function useI18n() {
  const l = useSyncExternalStore(subscribe, () => lang, () => "en" as Lang);

  const t = (key: string, vars?: Vars): string => {
    let s = (l === "ur" && UR[key]) || key;
    if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
    return s;
  };

  const loc = l === "ur" ? "ur-PK" : "en-GB";
  const toDate = (v: When) => (v instanceof Date ? v : new Date(v as string | number));
  const fmt = (v: When): string => {
    if (v == null || v === "") return "";
    const d = toDate(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(loc, { dateStyle: "medium", timeStyle: "short" });
  };
  const clock = (v: When): string => {
    if (v == null || v === "") return "";
    const d = toDate(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  // "Welcome *back*" -> Welcome <em>back</em>
  const rich = (key: string): ReactNode =>
    t(key).split(/(\*[^*]+\*)/g).map((p, i) =>
      p.startsWith("*") && p.endsWith("*") ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>);

  return { t, rich, fmt, clock, lang: l, setLang };
}

export function LangSwitch({ compact }: { compact?: boolean }) {
  const { lang: l, setLang: set } = useI18n();
  return (
    <div className="seg" role="group" aria-label="Language" style={compact ? { fontSize: 12 } : undefined}>
      <button type="button" aria-pressed={l === "en"} onClick={() => set("en")}>EN</button>
      <button type="button" aria-pressed={l === "ur"} onClick={() => set("ur")}>اردو</button>
    </div>
  );
}
