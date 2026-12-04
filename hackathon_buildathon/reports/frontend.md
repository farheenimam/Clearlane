# Module report: frontend (dashboard)
Next.js 15 dashboard "Clearlane" in web/: Overview (KPIs+sparklines, run-time chart, verdict donut, activity), Shipments, Shipment review (upload/corrected upload, live SSE status, findings with both values + verbatim citations, Urdu/EN verdict, supplier EN/ZH draft->approve->send, GD checklist, overrides with reason, audit timeline), Documents, Suppliers (allowlist), Rules library. Dark design system per brief; plain CSS tokens, no UI/chart libraries; reduced-motion honoured; focus rings; status never colour-only.
Verified: tsc clean, next build ok, real flow via proxy with real Gemini (scripts/demo_flow.py), screenshots in reports/screens/.
Not done: Lighthouse, Playwright assertions, i18n message files (UI copy is English; verdict Urdu).
