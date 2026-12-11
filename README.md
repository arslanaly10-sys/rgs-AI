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
| Client admin manages their own users and roles | sign in as Khalid (Aramco admin) → `/people` |
| Compliance register, PDPL requests, post-quantum crypto inventory | `/compliance` |
| Crew optimiser pilot | `/optimizer` |
| Management and client dashboards: donuts, trend graphs, VO and request boards, site scorecard; management can "view as" any client | `/insights` (or **Open dashboards** on the home page) |

### Added in stages 12–15

| Story | Where |
|---|---|
| Project 360: one page per project with health, commitments, agents and documents | `/projects` |
| Site instruction → agent acknowledges → variation drafted with an estimate | `/instructions` |
| Handover blocked while a category-A punch item is open | `/handover` |
| NCR raised → RGS root cause and fix → the client verifies and closes it | `/findings` |
| Issue a new document revision (with upload); the client returns code B or C | `/documents`, `/docreview` |
| Aramco finance queries an invoice, RGS answers, finance approves it for payment (ZATCA QR tax invoice) | sign in as Abeer → `/billing` |
| Statement of account with aging buckets and a running ledger | `/statement` |
| Live rental meter; client asks for an off-hire in one click | `/equipment` |
| Turnaround war room: Gantt, critical path, start-up countdown (Arabic works too) | sign in as Yousef → `/warroom` |
| Raise "worker fell…" as P3 → the concierge agent makes it P1 and routes it to HSE → resolve → client rates it | `/support` |
| Client admin invites a colleague, limits their sites, runs the quarterly access review | sign in as Khalid → `/people` |
| Escalation ladder with call / email / WhatsApp | `/contacts` |
| Standards map: Aramco GI / SAES / SACS-002, NCA, PDPL, ZATCA, ISO — each linked to its evidence | `/standards` |
| Every client ask from every channel in one queue, pre-triaged by agents | sign in as RGS admin → `/intake` |
| Tender pipeline with compliance checklists; mark a bid won | `/crm` |
| Board value case — change any assumption and the payback moves; save a baseline | `/value` |
| Systems, agents, data classes and the go-live steps | `/integrations` |
| Searchable bilingual help centre and glossary | `/help` |

### Sign-in and connections

| Story | Where |
|---|---|
| Sign in with email and password (`rgs-demo-2026`); RGS and Aramco accounts then ask for a two-step code. The sample accounts' current codes are listed under the form, because there is no phone in a demo | `/login` |
| A client admin makes two-step compulsory; their colleague scans a QR code at next sign-in and gets ten one-time recovery codes | sign in as a client admin → `/security` |
| Connect a client's own Microsoft Entra ID or Google sign-in (issuer, client ID, secret; the secret is stored encrypted). People then type their work email and sign in through their company | `/security` |
| Your own two-step, new recovery codes, password and recent sign-ins | `/account` |
| Import an existing scaffold register from Excel or CSV: every row is checked and shown first; standing scaffolds arrive untagged and wait for an RGS inspection | `/scaffolds/import` |

The presenter shortcut ("Enter as …") still skips sign-in so the demo stays quick; the real build would not have it.

### Owner targets

| Story | Where |
|---|---|
| The owner sets a target and an amber band for ten figures (valid tags, TRIR, overdue safety actions, margin, money overdue, lowest cash, stock loss, quote win rate, Saudi share, designs waiting); each shows green, amber or red with a word and an icon, the gap in plain words, who set it and why | `/targets` |
| The home dashboard lists every figure off or close to its target, worst first, each linking to the page that explains it | `/` as an RGS manager or admin |
| The HSE TRIR tile is coloured against the owner's target, not a fixed number | `/hse` |

Only the administrator and RGS managers can change a target; every change is in the audit trail with the old and new values.

### Arabic screens

The home page, command centre, wall screen, client home and activity feed read fully in Arabic: the sample records have Arabic wording (`web/src/lib/sample-ar.ts`) and every alert the system writes has an Arabic body. Tag numbers, drawing references and people's names stay as written. Text people type is shown in the language they typed it.

### Transport and purchasing

`/transport` holds the fleet (our trucks and hired ones), their registration (istimara) and Aramco vehicle entry pass dates, and every delivery note. Planning a run checks the truck's papers (an Aramco site needs a valid entry pass), its load limit against the weight of the pieces, and the stock at the start, then issues a delivery note (`/transport/[id]`, printable with signature lines). Receiving it records what came off the truck, reports any shortage to the manager, and charges the run to the job's transport cost.

`/purchasing` holds suppliers and purchase orders. An RGS manager approves orders up to SAR 250,000 with VAT, the administrator above that; nobody approves their own order, and orders to suppliers not on the approved list cannot be approved. Goods received go into stock where delivered and, on a job's order, into that job's material cost. The supplier's invoice is checked against what actually arrived (within 1%), so an invoice for goods not yet delivered is held. The rules are in `web/src/lib/transport.ts` and `web/src/lib/purchasing.ts`, tested in `web/tests/transport-purchasing.test.ts`.

A critical review of gaps and next stages is in [`docs/CRITICAL-REVIEW.md`](docs/CRITICAL-REVIEW.md).

## Deploy to Vercel with Neon Postgres

The Vercel project **rgs-portal-demo** is linked to this repository (root directory `web`, production
branch `claude/rgs-demo`); every push deploys. `SESSION_SECRET` is already set there.

1. **Database (one time).** Vercel → project *rgs-portal-demo* → **Storage** → **Create Database** →
   **Neon** (free plan) → connect it to the project for Production and Preview. This adds
   `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) automatically.
2. **Redeploy.** Deployments → latest → *Redeploy*. The `vercel-build` script generates the Prisma client,
   creates the tables over the direct URL, loads the demo data **only if the database is empty**, then
   builds Next.js. At runtime the pooled URL gets `pgbouncer=true&connection_limit=1` automatically.
3. **Optional variables:** `ANTHROPIC_API_KEY` for live AI (otherwise agents use their scripted fallback),
   `HOOK_SECRET` for a WhatsApp / Teams / email relay, `RGS_RESEED=1` for one deploy to reload the demo.

Keys are entered only in the Vercel dashboard — never in the code, the chat or a commit.
`TZ` is reserved on Vercel; the app sets Riyadh time itself.

> Data residency: Vercel and Neon regions are outside the Kingdom. That is fine for a fictional-data demo;
> production for Aramco-tier data must run on in-Kingdom hosting (see `/standards` and `/integrations`).

## How it is built

- Next.js 15 (App Router, server actions), React 19, Tailwind 4, Prisma 6, PostgreSQL 16.
- Motion with [GSAP](https://gsap.com) (free, including plugins) in `web/src/components/Motion.tsx`: cards cascade in as they
  scroll into view, KPIs count up to their real value, chart columns grow, lines draw and donut slices sweep. Pages only
  add `data-anim` / `data-count` / `data-bar` / `data-line` / `data-arc` / `data-fill`; with reduced motion nothing moves,
  and print always shows everything.
- Login hero (`web/src/components/Hero.tsx` + `HeroFx.tsx`): original design with live numbers from the database (same
  tag-compliance rule as the dashboard), product cards over a credited site photo, SplitText word reveal, pointer parallax.
- Components from [React Bits](https://github.com/DavidHDev/react-bits) in `web/src/components/bits/` (MIT +
  Commons Clause, licence alongside): SpotlightCard on the sign-in cards and Magnet on the hero buttons. Both respect
  reduced motion; Magnet ignores touch. (ShinyText was removed with the hero label after the Hallmark audit.)
- Dashboard headers (`PageHeader backdrop=…`, `web/src/components/HeaderBackdrop.tsx`): React Bits WebGL backgrounds,
  one per dashboard: contour lines (main dashboard), radar (command centre, war room), waves (management, client,
  owner), dot grid (board value case). Low opacity, faded out under the title, mirrored in Arabic, hidden in print,
  loaded only in the browser; without WebGL2 the header is plain.
- Home dashboards (`web/src/app/(portal)/page.tsx`, `web/src/components/dash.tsx`): greeting with quick actions, a
  health panel (tag compliance, what it is made of, 14-day inspection trend), a ranked "Needs you today" list, KPI
  tiles, and site tiles with a tag-status bar. Layout patterns studied on refero.design; the design is our own.
- Navigation (`web/src/components/SideNav.tsx`): sidebar collapses to an icon rail (remembered in a cookie, so no
  flicker), Ctrl/⌘+K page finder with arrow keys and Enter, account card, and a full-screen drawer on phones.
  Sidebar patterns studied on navbar.gallery.
- Closing call-to-action bands (`web/src/components/CtaBand.tsx`): the board value case ends by asking for the
  decision (a 90-day pilot, with payback and net figures that follow the inputs, labelled as modelled, and a
  print-friendly copy), and the sign-in page ends with one-click entry as the Aramco client, an inspector or the
  admin. Patterns studied on cta.gallery; the design is our own.
- Claude API via the official `@anthropic-ai/sdk`, structured JSON outputs, server-side model fallback.
- **The "local model" is a label.** The proposal routes restricted/PII data to an on-premises model. In this
  demo Claude serves both routes; the route is recorded on every AI action so the governance story is visible.
- Feature-by-feature mapping to the proposal, including what is simulated: [docs/ARCHITECTURE-MAPPING.md](docs/ARCHITECTURE-MAPPING.md).

## Branding

Colours and logo are placeholders. Change the `--brand`, `--brand-accent` variables in
`web/src/app/globals.css` and replace the "RGS" mark in `web/src/components/Shell.tsx`.
When you change a colour, update `web/design/rgs-design-dna.json` too: `npm test` fails until they match.

## Design DNA

`web/design/rgs-design-dna.json` describes the portal's look as one machine-readable file, written with the
[design-dna](https://github.com/zanwei/design-dna) skill (MIT, vendored in `.claude/skills/design-dna/`). It
covers three parts: tokens (colour, type, spacing, radius, motion, components), style (mood, composition,
voice) and effects (the WebGL backdrops, scroll animations, cursor effects), with every schema field filled.
Hand it to a designer or an agent building a new screen so it matches.

- Colours are the CSS tokens, not guesses. The `measured_palette` is a pixel measurement of the sign-in page;
  `web/design/measurements/` holds the same measurement for the home dashboards and the value case.
- `web/tests/design-dna.test.ts` checks that every schema field is filled, that the colours equal the tokens
  in `globals.css`, and that the measured navy and orange stay within a small ΔE of the tokens.
- To re-measure after a visual change (screenshot at 1440×900, then):

  ```bash
  npm install --prefix .claude/skills/design-dna/scripts
  node .claude/skills/design-dna/scripts/measure-colors.mjs login.png > web/design/measurements/login.json
  node .claude/skills/design-dna/scripts/verify.mjs login.png web/design/rgs-design-dna.json
  ```

## Hallmark audit

[Hallmark](https://github.com/nutlope/hallmark) (MIT, vendored in `.claude/skills/hallmark/`) is a design
skill with a browser linter, `sloplint`. It was run on the sign-in page and five signed-in screens, and its
findings were fixed at polish depth: floor failures went from 9 to 1 on `/login` and from 184 to 28 on the app
screens, the remaining ones waived with reasons. Dashes and middle dots were then removed from all portal text. The full report, with what was fixed, waived and left, is
`web/design/hallmark-audit.md`.

To run it again (with the dev server on port 3000; the linter needs `puppeteer-core` and a Chrome):

```bash
npm install --prefix /tmp/hallmark puppeteer-core
HALLMARK_PUPPETEER=/tmp/hallmark/node_modules/puppeteer-core CHROME_PATH=/path/to/chrome \
  node .claude/skills/hallmark/scripts/sloplint.mjs --url http://localhost:3000/login --genre modern-minimal
```

When Chrome runs as root, point `CHROME_PATH` at a small wrapper that adds `--no-sandbox`. The skill's image
generator and hook installer are not used here.

## Build status

- [x] Stage 1 — app shell, two-tier sign-in, EN/AR, role dashboards, scaffold lifecycle, inspections, QR tags, alerts, audit trail, guided demo
- [x] Stage 2 — workforce & certifications, crew eligibility, progress, timesheets, variations, client requests
- [x] Stage 3 — materials & Oracle sync (simulated), live AI features
- [x] Stage 4 — compliance, PDPL tools, PQC inventory, device registry, offline sync, optimiser, user management
- [x] Stages 5–11 — service lines, HSE & permits, restricted-site access, security hardening, asset tags & CUI, agentic AI platform
- [x] Stage 12 — client delivery: Project 360, lifecycle, commitments, instructions, sign-offs, handover
- [x] Stage 13 — quality & document control: NCRs, CAPA, ITPs, inspections, document register and client review
- [x] Stage 14 — ZATCA invoices, statement of account, rental meter, turnaround war room
- [x] Stage 15 — support desk, contacts, people & access, help, standards map, integrations, board value case, RGS intake and tenders, Vercel/Neon deploy scripts
- [ ] Deploy to a public URL (needs your Vercel and Neon accounts — see above)
