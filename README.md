# RGS Client Portal — working demo

Bilingual (English/Arabic, full RTL) demo of the RGS client portal described in the
*RGS Client Portal — Proposal & Solution Architecture*. All data is fictional and resets on every start.

> **Internal demo.** Real client names (Saudi Aramco, SABIC, Sadara, Saipem) appear for an internal RGS
> presentation only, with fictional sites and data, and do not imply endorsement. Remove or replace
> them before showing the demo outside RGS.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. Postgres starts, tables are created and demo data is loaded fresh.

**Live AI:** set `ANTHROPIC_API_KEY` in your shell (or a `.env` file next to `docker-compose.yml`) before
starting. Without it the app runs normally and the AI buttons say "AI unavailable" instead of showing
made-up output. The model defaults to `claude-opus-5-5` (override with `ANTHROPIC_MODEL`).

### Without Docker

```bash
cd web
cp .env.example .env   # point DATABASE_URL at a local Postgres 16, add ANTHROPIC_API_KEY
npm install
npm run setup          # create tables + load demo data
npm run dev
```

## Demo sign-in

- **Web (commercial tier):** pick any demo user on `/login`, or switch user from the header.
- **Site terminal (restricted tier):** `/kiosk`, badge + PIN `1234`, e.g. `RGS-2002` (supervisor),
  `RGS-2001` (inspector), `ARC-9003` (Aramco inspector, registered for ABQ-P3 only).
- **Guided demo:** the orange *Guided demo* button walks through "a day on site" in about 10 minutes.
- **Reset:** *Admin › Reset demo data* (RGS admin or manager) reloads the seed.

## What to try

| Story | Where |
|---|---|
| Tag expired but scaffold still in use → inspect on a tablet → client inspector co-signs at the terminal | `/scaffolds?site=abq`, `ABQ-P3-SC-0011` |
| Bilal Khan's offshore BOSIET expired → blocked from the Safaniyah crew → HR scans his new certificate with AI → eligible | `/workforce/crew?site=saf`, `/assistant/extract` |
| ABQ-P3 gas-test delay → AI drafts a standby variation using contract §7.1 → RGS approves → Aramco approves | `/progress/variations` |
| Timesheet mismatches (wrong site, 15.5 h shift, duplicates) → rule checks + AI reconciliation | `/progress/timesheets` |
| Ask the assistant in Arabic or English; ask something off-topic and see it refuse without a source | `/assistant` |
| Material loss at JUB-U12 in SAR, ERP conflict to resolve | `/materials` |
| Offshore link drops, inspections queue on the site node, sync finds a conflict | `/admin/sync` |
| Client admin manages their own users and roles | sign in as Khalid (Aramco admin) → `/admin` |
| Compliance register, PDPL requests, post-quantum crypto inventory | `/compliance` |
| Crew optimiser pilot | `/optimizer` |
| Management and client dashboards: donuts, trend graphs, VO and request boards, site scorecard; management can "view as" any client | `/insights` (or **Open dashboards** on the home page) |

A critical review of gaps and next stages is in [`docs/CRITICAL-REVIEW.md`](docs/CRITICAL-REVIEW.md).

## How it is built

- Next.js 15 (App Router, server actions), React 19, Tailwind 4, Prisma 6, PostgreSQL 16.
- Claude API via the official `@anthropic-ai/sdk`, structured JSON outputs, server-side model fallback.
- **The "local model" is a label.** The proposal routes restricted/PII data to an on-premises model. In this
  demo Claude serves both routes; the route is recorded on every AI action so the governance story is visible.
- Feature-by-feature mapping to the proposal, including what is simulated: [docs/ARCHITECTURE-MAPPING.md](docs/ARCHITECTURE-MAPPING.md).

## Branding

Colours and logo are placeholders. Change the `--brand`, `--brand-accent` variables in
`web/src/app/globals.css` and replace the "RGS" mark in `web/src/components/Shell.tsx`.

## Build status

- [x] Stage 1 — app shell, two-tier sign-in, EN/AR, role dashboards, scaffold lifecycle, inspections, QR tags, alerts, audit trail, guided demo
- [x] Stage 2 — workforce & certifications, crew eligibility, progress, timesheets, variations, client requests
- [x] Stage 3 — materials & Oracle sync (simulated), live AI features
- [x] Stage 4 — compliance, PDPL tools, PQC inventory, device registry, offline sync, optimiser, user management
- [ ] Deploy to a public URL
