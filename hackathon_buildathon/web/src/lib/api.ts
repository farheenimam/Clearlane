// Thin client for the FastAPI contract (api/openapi.yaml). Same-origin via the Next.js /v1 rewrite.
export const LANDING_URL = (process.env.NEXT_PUBLIC_LANDING_URL || "http://localhost:3001").replace(/\/+$/, "");

export type Tier = "blocker" | "warning" | "pk_specific";
export type Outcome = "clear" | "fix_first" | "hold_risk";
export type FValue = { document_id: string | null; doc_type: string; value: string | null; unit?: string | null; confidence?: number | null };
export type Citation = { source_id: string; title: string; number: string | null; url: string; quote: string; locator: string | null; effective_date: string | null; fetched_at: string; sha256: string };
export type Finding = { id: string; tier: Tier; severity: string; rule_code: string; field: string; title: string; values: FValue[]; suggested_fix: string; status: string; needs_human_review: boolean; cannot_confirm: boolean; citations: Citation[] };
export type Field = { value: string | null; confidence: number; low_confidence: boolean };
export type Doc = { id: string; filename: string; doc_type: string; language: string | null; version: number; superseded: boolean; status: string; fields: Record<string, Field>; suspicious_instructions: string[]; created_at: string };
export type Verdict = { id: string; outcome: Outcome; overridden_outcome: Outcome | null; text_ur: string; text_en: string; value_diff_ok: boolean; fallback_template_used: boolean; model: string | null; created_at: string };
export type Run = { id: string; trigger: string; status: string; started_at: string; finished_at: string | null; diff: Record<string, number> | null };
export type Case = { id: string; title: string; importer_name: string; importer_ntn: string; status: string; created_at: string; counts: Partial<Record<Tier, number>> };
export type CaseDetail = Case & { documents: Doc[]; findings: Finding[]; verdict: Verdict | null; runs: Run[] };
export type Me = { id: string; email: string; org_name: string; role: "importer" | "clearing_agent" };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

function csrf(): string {
  return decodeURIComponent(document.cookie.split("; ").find((c) => c.startsWith("csrf="))?.slice(5) ?? "");
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  if (init.method && init.method !== "GET") headers.set("X-CSRF-Token", csrf());
  const res = await fetch(`/v1${path}`, { ...init, headers, credentials: "same-origin",
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login")) { clearCache(); location.href = "/login"; }
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new ApiError(res.status, e.code ?? "error", e.message ?? res.statusText);
  }
  if (path.startsWith("/auth/logout") || path.startsWith("/auth/login")) clearCache();
  if (init.method && init.method !== "GET" && !path.startsWith("/auth")) invalidate(WRITE_SCOPE);  // a successful write changes cached lists
  return res.status === 204 ? (undefined as T) : res.json();
}

/** presigned upload: get URL -> PUT bytes -> finalize (server re-checks magic bytes). */
export async function uploadDoc(caseId: string, file: File, declared: string, supersedes?: string) {
  const u = await api<{ document_id: string; url: string; headers: Record<string, string> }>(
    `/cases/${caseId}/documents/upload-url`,
    { method: "POST", json: { filename: file.name.slice(0, 200), mime: file.type || "application/pdf", size_bytes: file.size, declared_type: declared, supersedes_id: supersedes ?? null } });
  const put = await fetch(u.url, { method: "PUT", body: file, headers: u.headers });
  if (!put.ok) throw new ApiError(put.status, "upload_failed", "Upload failed");
  return api<Doc>(`/cases/${caseId}/documents/${u.document_id}/finalize`, { method: "POST" });
}

export const DOC_LABEL: Record<string, string> = {
  commercial_invoice: "Commercial invoice", packing_list: "Packing list", bill_of_lading: "Bill of lading",
  certificate: "Certificate", case: "Importer record", required: "Required", rule: "Rule", unknown: "Unknown",
};
export const OUTCOME_LABEL: Record<string, string> = {
  clear: "Clear", fix_first: "Fix first", hold_risk: "Hold risk", processing: "Processing",
  awaiting_documents: "Awaiting documents", needs_review: "Needs review", failed: "Failed",
};
export const TIER_LABEL: Record<Tier, string> = { blocker: "Blocker", warning: "Warning", pk_specific: "PK permit" };
export const fmtTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/* ---- event-driven cache ----
   A GET result is kept until something says it changed (a pipeline event from the org stream, or a successful write
   by this user). There is no timer: opening a page again never refetches data that is still fresh. */
type Entry = { data: unknown; fresh: boolean };
type Listener = (prefixes: string[] | null) => void;
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Set<Listener>();
const WRITE_SCOPE = ["/cases", "/metrics", "/supplier-contacts", "/documents"];  // rules never change from a user action
let pending: string[] | null | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const hits = (key: string, prefixes: string[] | null) => !prefixes || prefixes.some((p) => key.startsWith(p));

/** Mark cached data stale (null = everything). Mounted views refetch once, after a short pause that merges bursts of events. */
export function invalidate(prefixes: string[] | null = null): void {
  store.forEach((e, k) => { if (hits(k, prefixes)) e.fresh = false; });
  [...inflight.keys()].forEach((k) => { if (hits(k, prefixes)) inflight.delete(k); });
  pending = pending === undefined ? prefixes : pending === null || prefixes === null ? null : [...pending, ...prefixes];
  clearTimeout(timer);
  timer = setTimeout(() => { const p = pending ?? null; pending = undefined; listeners.forEach((fn) => fn(p)); }, 250);
}

export function subscribe(fn: Listener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Whatever is cached for a path, fresh or stale (stale data is shown while the refetch runs). */
export function peek<T>(path: string): T | undefined {
  const hit = store.get(path);
  if (hit) return hit.data as T;
  // after a page reload the memory cache is empty: show the last copy from this tab at once (marked stale, so it refetches quietly)
  try {
    const raw = typeof window !== "undefined" ? sessionStorage.getItem(SS + path) : null;
    if (raw) { const data = JSON.parse(raw); store.set(path, { data, fresh: false }); return data as T; }
  } catch {}
  return undefined;
}
const SS = "cl:";
export function clearCache(): void {
  store.clear(); inflight.clear();
  try { Object.keys(sessionStorage).filter((k) => k.startsWith(SS)).forEach((k) => sessionStorage.removeItem(k)); } catch {}
}

/** Fresh cache hit: no network. Otherwise one shared request, however many components ask. */
export function load<T>(path: string): Promise<T> {
  const hit = store.get(path);
  if (hit?.fresh) return Promise.resolve(hit.data as T);
  const running = inflight.get(path);
  if (running) return running as Promise<T>;
  const p: Promise<T> = api<T>(path)
    .then((data) => { if (inflight.get(path) === p) { store.set(path, { data, fresh: true }); inflight.delete(path); try { sessionStorage.setItem(SS + path, JSON.stringify(data)); } catch {} } return data; })
    .catch((e) => { if (inflight.get(path) === p) inflight.delete(path); throw e; });
  inflight.set(path, p);
  return p;
}

/** Older helpers (Documents, Suppliers). The ttl argument is ignored: freshness now comes from events, not time. */
export const cached = <T>(path: string, _ttl?: number): Promise<T> => load<T>(path);
export async function swr<T>(path: string, onData: (d: T) => void | Promise<void>, _ttl?: number): Promise<void> {
  const hit = store.get(path);
  if (hit) { await onData(hit.data as T); if (hit.fresh) return; }
  await onData(await load<T>(path));
}