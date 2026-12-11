# Demo feature → proposal mapping

How each part of this demo maps to the *RGS Client Portal — Proposal & Solution Architecture*.
"Real" means it works end to end in the demo. "Simulated" means the behaviour is shown but the
production mechanism is replaced by a stand-in, and the stand-in is named.

| Proposal section | Demo feature | Where | Real / simulated |
|---|---|---|---|
| Objectives | KPI tiles on the RGS dashboard (valid tags %, inspections in 7 days, ineligible on crews, VO approval %, material loss) | `/` · `src/lib/kpis.ts` | Real (computed from data) |
| Objectives › reporting | Management and client dashboards (donut, line, column and bar charts, VO and request kanban boards, site scorecard, "view as client", print to PDF) | `/insights` · `src/lib/insights.ts` · `src/components/charts.tsx` | Real (computed live from data). Saudization target of 30% is illustrative |
| Scope › Modules — scaffolds | Full lifecycle (request → design → erect → inspect → active → modify → dismantle), checklists modelled on 9614/9615/9616, QR tags, scan | `/scaffolds`, `/scaffolds/[id]`, `/tag/[id]`, `/t/[tagNo]` | Real. Checklists are demo replicas, not the official forms |
| Scope › Modules — workforce | Worker profiles, certificates, medical, Saudization, per-site eligibility rules, crew builder that blocks ineligible workers | `/workforce`, `/workforce/crew` · `src/lib/eligibility.ts` | Real |
| Scope › Modules — progress | Daily reports, badge timesheets with rule checks, supervisor approval, variations AI draft → RGS → client | `/progress/*` | Real |
| Scope › Modules — materials | Stock by yard/site, counts, loss in SAR, transfers, ERP sync and conflicts | `/materials` | Real, except Oracle ERP, which is **simulated** (no Oracle connection) |
| Scope › Users and roles | Client rep, RGS manager, inspector, supervisor, HR, storekeeper, client inspector (terminal co-sign), client admin managing own users | `/login`, `/kiosk`, `/admin`, `/security`, `/account` | Real role checks. Real password sign-in with lockout, authenticator-app two-step with recovery codes, and company sign-in (OpenID Connect) that each organization connects from `/security`. No client has connected a live identity provider yet; it was tested against a stand-in provider |
| Solution architecture — two tiers | Commercial tier (web) vs restricted tier (site terminals), tier badge, PII masking by tier and role | Shell header · `src/lib/mask.ts` | Tier is a **session label**; both tiers run in one app and one database in the demo |
| Solution architecture — site terminals | Kiosk badge + PIN sign-in, registered/MDM devices only, idle logout, site banners | `/kiosk` | Badge tap and PIN are **simulated** in the browser |
| AI capabilities | Cited EN/AR assistant, certificate/iqama extraction, timesheet reconciliation, variation drafting, agentic follow-ups | `/assistant`, `/assistant/extract`, timesheets, variations · `src/app/actions/ai.ts` | Real calls to the Claude API when `ANTHROPIC_API_KEY` is set |
| AI capabilities — routing | "Local model" route for restricted/PII data, "KSA cloud" route for commercial data | `src/lib/ai.ts` `routeFor` | **Label only**: Claude serves both routes in the demo |
| AI capabilities › Guardrails | AI-draft badge, confidence, sources, approve/reject on every output; every AI action audited; AI never sets a tag colour; assistant refuses without a source; documents filtered by organisation before retrieval | `src/components/Ai.tsx`, `AiAction` table, audit trail | Real |
| Security › Compliance | SACS-210 / NCA ECC / PDPL control register | `/compliance` | Register is **sample data** |
| Security › Sensitive data | Medical detail HR-only, masked iqama/passport, biometric consent (opt-in) with withdrawal | `/workforce/[id]` | Real |
| Security › Access | Audit trail of who/what/when/device/badge, client-scoped audit view, device registry, inactive users blocked | `/audit`, `/admin/devices`, `/admin` | Real. Sessions are unsigned demo cookies (not production auth) |
| Security › Post-quantum | Crypto inventory per link with PQC migration status | `/compliance` | Inventory is **sample data**; no PQC crypto runs in the demo |
| Integrations — offshore | Site link down/up, offline inspection queue on the site node, sync, conflict view (newer tag decision always wins) | `/admin/sync` | Network loss is **simulated** with a toggle |
| Integrations — notifications | In-app alerts, email/SMS/WhatsApp outbox (office staff only), kiosk banners | `/alerts` | Outbox is **simulated**; nothing is sent |
| Delivery plan — pilot track | Quantum-inspired crew optimiser (QUBO-style energy, simulated annealing) vs greedy baseline | `/optimizer` · `src/lib/optimizer.ts` | Real algorithm on classical hardware, labelled **pilot**; suggestions only |
| — | Rule-based alerts (expiring/expired tags, overdue inspection, design not approved, ineligible worker, material loss, ERP conflict, rogue device) | `src/lib/alerts.ts` | Real, deterministic (not AI) |
| — | Guided demo "a day on site" | Orange button in the header · `src/lib/guide.ts` | Real |

## Not in the demo

- Production authentication (PKI / FIDO2 badges, real SSO), signed sessions and rate limiting.
- Physical separation of the two tiers, on-premises local model, HSM key custody.
- Live Oracle ERP, SMS/WhatsApp/email gateways and MDM integration.
- Brand assets: colours and logo are placeholders (`web/src/app/globals.css`, `--brand*` variables).
