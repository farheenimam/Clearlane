"use client";
import { useEffect, useState } from "react";
import { ApiError, invalidate, load, peek, subscribe } from "@/lib/api";

/** Data for a GET path, shared between pages. It fetches only when nothing fresh is cached and refetches only after an event marks it stale. */
export function useLive<T>(path: string | null): { data: T | null; error: string } {
  const [data, setData] = useState<T | null>(() => (path ? (peek<T>(path) ?? null) : null));
  const [error, setError] = useState("");
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const run = () => load<T>(path)
      .then((d) => { if (alive) { setData(d); setError(""); } })
      .catch((e) => { if (alive) setError(e instanceof ApiError ? e.message : "network"); });
    const hit = peek<T>(path);
    if (hit !== undefined) setData(hit);
    run();
    const off = subscribe((p) => { if (!p || p.some((x) => path.startsWith(x))) run(); });
    return () => { alive = false; off(); };
  }, [path]);
  return { data, error };
}

/** One org-wide event stream for the whole app: every pipeline event marks the case lists and metrics stale. */
export function useOrgEvents(): void {
  useEffect(() => {
    let opened = false;
    const es = new EventSource("/v1/events");
    es.onopen = () => { if (opened) invalidate(); opened = true; };  // a reconnect may have missed events, so resync everything
    es.onmessage = () => invalidate(["/cases", "/metrics", "/documents"]);
    return () => es.close();
  }, []);
}