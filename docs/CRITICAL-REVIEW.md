# RGS Portal demo — critical review

A deliberately harsh review of the demo as it stands, written from three seats: an RGS operations director, a client (Aramco / SABIC-type) contract owner, and a security/IT reviewer. It lists what is **missing**, what is **weak**, and what should be **added next**, in priority order.

Legend: 🔴 blocks a real pilot · 🟠 a client or management user will ask for it in the first demo · 🟡 nice to have / later.

---

## 0. What was added in this round

- **`/insights` — high-level dashboards** for management and clients, linked from the home page and the side nav ("Dashboards").
  - **Six KPI tiles:** live scaffolds and m³, tag compliance, inspections, crew eligibility, VOs awaiting the client, and material loss (management) or delay hours (client).
  - **Pie/donut charts:** tag status, scaffold lifecycle stage, man-hours by client, and variation value by status.
  - **Graphs:** inspections per day (stacked by result), scaffold volume erected/dismantled (line), insulation m² and man-hours per day (columns), and delay hours by site (bars).
  - **Boards:** a variation (VO) kanban by status and a client request board (open / in progress / closed).
  - **Workforce & materials (management only):** eligibility by site, Saudization meters, certificates expiring, and material loss by location.
  - **Site scorecard:** one row per site that combines safety, crew, delay, requests and loss.
  - **Filters:** period (7 / 14 complete days) and site. Management can **"View as" any client** to preview exactly what that client sees.
  - **Every chart** has hover tooltips, a legend, a text label for each status colour, and a "View as table" fallback. The page works in EN and AR (RTL) and prints to PDF.
  - **Client scoping:** clients only see their own sites and contract figures. Crew numbers are shown as counts only, with no worker identities.
- **Security fixes found during this review:** timesheet approve/reject and crew removal now check the caller's role. Before, any logged-in user, including a client, could call them.

---

## 1. Commercial — the biggest gap 🔴

The portal tracks *work* but not *money*. For a scaffolding contractor, the money is the reason clients and management log in.

| Missing | Why it matters | What to add |
|---|---|---|
| **Scaffold hire / rental billing** | Scaffolding is billed as erection + dismantle + **weekly hire per m³ on site**. Today nothing computes days-on-hire. | Hire clock per scaffold (erected → dismantled), rate card per contract, auto-calculated weekly hire. |
| **Rate cards / BOQ / contract schedule of rates** | VOs are free-typed SAR amounts with no link to contract rates. | Contract → rate lines (erect m³, dismantle m³, hire/week, insulation m², manpower hourly) → VO lines priced from them. |
| **Monthly valuation / invoice** | There is no "month-end" for either side. | Monthly valuation draft (work done + hire + approved VOs − retention), client certification, then export to ERP. |
| **Contract ceiling & burn** | Management can't see "SAR 4.2 m of SAR 6 m consumed". | Contract value, committed, certified and invoiced, with a burn-rate chart on `/insights`. |
| **Retention, advance payment, penalties/LDs** | These are standard in KSA EPC contracts. | Fields on the contract, shown on the valuation. |
| **Cost side (margin)** | Management has no labour or material cost vs revenue. | Cost rates per trade, then gross margin per site and contract. |
| **VO lifecycle** | Only draft → awaiting client → approved/rejected. | Instructed → quoted → negotiated → approved → invoiced; multi-level client approval (engineer → CSR → contracts); a revision history. |

## 2. Planning and work control 🔴/🟠

- 🔴 **Permit to work (PTW / ISSOW).** Aramco and SABIC sites run on permits. A scaffold erection with no permit reference is not credible. Add a permit number, issuer, validity and isolation list to every scaffold job and inspection.
- 🔴 **Work orders / job cards.** Client requests turn straight into scaffolds. Real flow: request → survey → design → quote/VO → work order → erect → inspect → hand over. Model the work order and its status.
- 🟠 **Planning board / calendar.** No Gantt, no look-ahead, and no "inspections due this week" calendar. Add a 2-week look-ahead board per site with drag-to-reschedule.
- 🟠 **Scaffold design workflow.** No upload of design calcs or drawings, no revision control, and no engineer approval for non-standard scaffolds (above 20 m, cantilever, loading bays).
- 🟠 **Handover certificate.** No formal client acceptance or handover document when a scaffold is put into service.
- 🟡 **JSA / method statement links** per job.

## 3. HSE — thin for an oil & gas client 🔴/🟠

- 🔴 **Incident / near-miss / unsafe-act reporting**, with investigation, root cause and **CAPA** tracking. Only "safety observation" exists as a request type.
- 🔴 **HSE statistics:** man-hours worked (already captured), LTI, TRIR/LTIFR, days without LTI. Clients put these at the top of every monthly report. The data is already there (man-hours); the incident side is missing.
- 🟠 **Toolbox talks / daily pre-start briefings** with attendance (badge scan at kiosk).
- 🟠 **Weather / wind-speed stop-work.** Scaffold work stops above set wind speeds, which is a major source of delay claims. Integrate a weather feed or a manual wind log that auto-creates delay events.
- 🟠 **NCR / quality punch lists** and client audits.
- 🟡 Gas test records, confined-space and work-at-height rescue plans, PPE issue log.

## 4. Workforce 🟠

- 🟠 **Training matrix.** Certificates exist, but not *required-by-role* vs *held* (a gap matrix), and there is no training plan or booking.
- 🟠 **Iqama / visa / medical renewal workflow.** Expiry alerts exist, but there is no renewal task, owner or cost.
- 🟠 **Rotation and leave** (e.g. 28/28 offshore, annual leave, exit/re-entry). The optimizer assumes everybody is available.
- 🟠 **Real Nitaqat calculation.** The 30% Saudization target is illustrative. Nitaqat bands depend on activity, entity size and weighting rules; the bands should be configurable and computed per CR (commercial registration), not per site.
- 🟠 **Payroll exports:** WPS / Mudad, GOSI, overtime rules (Saudi Labour Law caps), Ramadan hours.
- 🟡 Accommodation and transport (bus manifests to site), competency assessments and skills grades, disciplinary records.

## 5. Materials 🟠

- 🟠 **Bill of materials per scaffold.** Material loss is computed per location, not per scaffold. Clients and auditors ask "what is standing on my plant?"
- 🟠 **Reservations / allocation** of stock to upcoming jobs, and **shortage alerts** from the planning board.
- 🟠 **Damaged / scrap / repair** states and write-off approval.
- 🟠 **Barcode / QR / RFID** on bundles and tubes. Counts are typed today.
- 🟡 Procurement (PR → PO), delivery notes, vehicle/logistics tracking, gate passes for materials leaving client sites.

## 6. Client experience 🟠

- 🟠 **Exports and scheduled reports.** The dashboard prints to PDF, but there is no Excel export, no "email me the weekly report every Sunday 07:00", and no branded monthly client report.
- 🟠 **SLA tracking.** Request response and completion times against contract SLAs, shown as an SLA breach count on the dashboard.
- 🟠 **Comments / threads** on requests, VOs and scaffolds, with @mentions. Today it is a single comment field.
- 🟠 **Document library.** The client can't upload their own documents (site rules, plot plans) or see a full contract file.
- 🟠 **Notification preferences and escalation.** Email/SMS/WhatsApp delivery (outbox is simulated), digest vs instant, and escalation after X hours.
- 🟠 **Plot-plan / map view.** Show scaffolds as pins on the client's unit plot plan, coloured by tag status. Clients think spatially.
- 🟡 Global search, Hijri date display option, delegation ("approve on my behalf while on leave"), and real PKI e-signature (Nafath / national PKI) instead of a click.

## 7. Dashboards — what is still missing even after this round 🟠

- **Trend vs target**, e.g. compliance % over 12 weeks rather than just today.
- **Period comparison** ("this month vs last month").
- **Drill-down from every chart.** Clicking a donut slice should open the filtered list. Today only the scorecard and VO links navigate.
- **Commercial charts** (burn, valuation, hire), which depend on §1.
- **HSE KPI panel** (TRIR, LTI-free days), which depends on §3.
- **Custom date range and month/quarter presets.** Only 7/14 days exists today.
- **Saved views and a TV/wall mode** for site offices.
- **Dark mode.**

## 8. Security & platform — must fix before any real data 🔴

| Issue | Today | Needed |
|---|---|---|
| Sessions | Unsigned cookie with the user id; anyone can edit it and become any user | Signed/encrypted session (iron-session / Auth.js) and SSO for RGS (Entra ID) and clients |
| Kiosk PINs | Stored in plain text | Hashed (argon2), with lockout |
| Rate limiting | None | Limits on login, kiosk PIN and AI endpoints |
| Authorization | Role checks scattered per action; three were missing (fixed now) | Central policy layer, row-level security in Postgres, automated authorization tests |
| Tier separation | "Restricted tier" and LOCAL_MODEL routing are labels | Separate DB/schema and network zone for restricted data; a genuinely local model endpoint |
| Audit log | Normal table; an admin could edit it | Append-only, hash-chained, exported to WORM storage |
| File storage | Photos and uploads are not persisted | Object storage in-Kingdom (KSA region), virus scanning, signed URLs |
| Migrations | `prisma db push` | `prisma migrate` with versioned migrations |
| Tests / CI | None | Unit tests for eligibility, alerts, optimizer and AI parsing; Playwright E2E for the guided demo; CI on every push |
| Time zone | Server local time | Store UTC, display Asia/Riyadh everywhere |
| Pagination | Lists sliced (e.g. 120 timesheets) | Server-side pagination and search |
| Observability | Console logs | Error pages, structured logs, tracing, uptime and alerting |
| Docker | Image untested; reseeds on every start | Tested image, seed only when empty, healthchecks |
| Data residency & PDPL | Described, simulated | Real KSA hosting, a DPIA, retention jobs, a data-subject request workflow that executes |

## 9. AI — honest gaps 🟠

- **Never run live in this environment** (no API key configured). All AI flows are built against the real API but untested end-to-end here. **First action:** add `ANTHROPIC_API_KEY` and run each AI flow once.
- **No evals.** There is no test set for extraction accuracy, reconciliation precision, or the assistant's refusal of out-of-scope questions.
- **Prompt injection.** Uploaded documents and certificates go straight into prompts. Add input isolation, output validation, and never let document text trigger actions.
- **Retrieval doesn't scale.** The assistant puts all shared documents into the prompt. A real deployment needs chunking + search (pgvector) and a knowledge-base upload screen.
- **No cost or usage tracking** per org/user, and no budget caps.
- **Arabic AI output** is not separately tested.

## 10. Demo & storytelling 🟡

- The **guided demo** doesn't yet cover the newer screens: AI assistant, certificate extraction, offline sync, optimizer and the new dashboards.
- There is **no before/after ROI story**: hours saved on timesheet reconciliation, faster VO approval, fewer expired-tag days. A one-page "value" panel would land better with management than more features.
- **Free-text data is English-only** (VO titles, request descriptions) even in Arabic mode.
- The **seed data is small** (6 sites, ~150 workers). Dashboards look sparse for a 2,000-worker contractor. Add a "large company" seed for scale demos and performance checks.

---

## Suggested next three stages

1. **Commercial core:** contracts, rate cards, hire clock, monthly valuation, and a burn chart on the dashboard.
2. **HSE + permits:** incidents/CAPA, TRIR/LTI panel, PTW numbers on jobs, and wind stop-work linked to delay events.
3. **Production hardening:** real auth/SSO, hashed PINs, RLS, migrations, tests + CI, in-Kingdom storage, a tamper-evident audit log, and live AI runs with an eval set.
