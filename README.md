# RGS Client Portal — working demo

Bilingual (English/Arabic) demo of the RGS client portal described in the
*RGS Client Portal — Proposal & Solution Architecture*. All data is fictional.

> Internal demo. Client names appear for an internal RGS presentation only and do not imply endorsement.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. Demo data is loaded fresh on every start.

To enable the live AI features, set `ANTHROPIC_API_KEY` before starting (see `web/.env.example`).

### Without Docker

```bash
cd web
cp .env.example .env   # point DATABASE_URL at a local Postgres 16
npm install
npm run setup          # create tables + load demo data
npm run dev
```

## Demo sign-in

- **Web sign-in (commercial tier):** pick any demo user on `/login`.
- **Site terminal (restricted tier):** `/kiosk`, badge + PIN `1234`, e.g. `RGS-2002` (supervisor), `RGS-2001` (inspector), `ARC-9003` (Aramco inspector, registered for ABQ-P3 only).
- **Guided demo:** the orange *Guided demo* button walks through "a day on site" in about 10 minutes.

## Build status

- [x] Stage 1 — app shell, two-tier sign-in, EN/AR, role dashboards, scaffold lifecycle, inspections, QR tags, alerts, audit trail, guided demo
- [ ] Stage 2 — workforce & certifications, crew eligibility, progress, timesheets, variations
- [ ] Stage 3 — materials & Oracle sync (simulated), live AI features
- [ ] Stage 4 — compliance, PDPL tools, PQC inventory, device registry, offline sync, optimizer
