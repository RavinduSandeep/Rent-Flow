# RentFlow — Construction Equipment Rental Management

A responsive **web application** for a construction-equipment rental company: inventory,
customers, rentals, a reliable return-reminder engine, returns/inspection, payments &
security deposits, and printable bilingual (English + සිංහල) documents. It runs in any
browser on desktop, laptop, tablet and phone, and uses the phone camera for ID capture,
QR scanning and damage/return photos.

> **Milestone 1 (this build) is local-first.** All data lives in the browser (IndexedDB
> via Dexie) behind a repository abstraction, so the app works fully offline and the
> mandated Supabase/PostgreSQL cloud (auth, storage, RLS, `pg_cron`) can be switched on
> later **without rewriting features**. See _Roadmap_ below.

---

## Run it locally (clone & start in 3 steps)

You only need **[Node.js](https://nodejs.org) 18+** installed (this was built on Node 24). No database or cloud account is required — it runs entirely in your browser.

```bash
# 1. Clone the repo
git clone https://github.com/RavinduSandeep/Rent-Flow.git
cd Rent-Flow

# 2. Install dependencies
npm install

# 3. Start the app
npm run dev
```

Then open **http://localhost:5173** in your browser and sign in with `admin` / `admin123`.

To try it on your **phone/tablet** (same Wi-Fi): run `npm run dev -- --host` and open the `Network:` URL it prints (e.g. `http://192.168.x.x:5173`).

> Tip: the app seeds demo data on first load and stores everything in your browser (IndexedDB). To reset to a clean state, open DevTools → Application → IndexedDB → delete the `rentflow` database, then refresh.

The database seeds itself on first load with settings, a demo bilingual catalog, one
customer and four demo users.

**Demo logins** (change after first login on the Users page):

| Username | Password    | Role          |
|----------|-------------|---------------|
| admin    | admin123    | Admin         |
| manager  | manager123  | Manager       |
| counter  | counter123  | Counter Staff |
| store    | store123    | Store Keeper  |

### Scripts

| Command            | Purpose                                        |
|--------------------|------------------------------------------------|
| `npm run dev`      | Start the dev server                           |
| `npm run build`    | Typecheck + production build to `dist/`         |
| `npm run preview`  | Preview the production build                    |
| `npm test`         | Run Vitest logic/acceptance tests               |
| `npm run test:e2e` | Run Playwright E2E (`npx playwright install` first) |

---

## What works today (Milestone 1)

- **Auth & RBAC** — 6 roles with capability-based route/element guards.
- **Inventory** — bulk (quantity) **and** serialized (per-unit) items; movements logged on
  every change; renting never changes total owned quantity; low-stock flagging.
- **Bilingual item & category names** — separate `name_en` / `name_si` / `alternative_name`
  fields; one search box finds items by English, Sinhala, alternative name, SKU, barcode,
  asset code or serial.
- **Customers** — full profile, **camera ID capture** (front/back) stored privately, ID
  masking, full rental & contact history.
- **New Rental wizard** — customer → dates → **reminder date** → items (bilingual search) →
  advance + deposit → confirm. Checkout is an **atomic transaction** that re-validates
  availability (no overselling within a browser) and moves inventory AVAILABLE→RENTED.
- **Reminder engine** — persisted reminders whose actionable status is **derived from
  rental state** (time vs reminder/return date **and** outstanding quantity) and
  re-evaluated on load, on a timer, and after every checkout/return. Auto-resolves when all
  items are returned; supports follow-ups, snooze/reschedule (history preserved), contacted.
- **Reminders page & dashboard center** — overdue/due-today/active with outstanding items
  (both names), balance, deposit, last contact, and one-tap Call / Contacted / Process
  Return / Snooze / Open.
- **Returns** — partial and full; per-item condition routing (good → available; damaged →
  damaged; maintenance-required → maintenance; lost); damage/return photos; auto status
  recompute and reminder resolution.
- **Payments & deposits** — advances and settlements kept separate from a security-deposit
  ledger (hold / refund / deduct / apply / forfeit).
- **Documents** — structured, printable **Invoice** and **Equipment Handover Note** with a
  QR code and correct **Sinhala rendering** (see below). Print or Save-as-PDF.
- **Dashboard, Calendar, Reports (CSV export), Maintenance, QR scan, Global search.**

### The mandatory acceptance flows are covered by tests

`src/tests/acceptance.test.ts` runs the §63 scenario (rent 1 mixer + 20 molds → reminder
activates → partial return of 1 mixer + 15 molds leaves 5 molds outstanding and the reminder
active → return the last 5 → rental RETURNED and reminder auto-RESOLVED, total owned constant)
and the §15 bilingual search scenario, plus over-rent prevention and damaged-return routing.

```bash
npm test
```

---

## Correct Sinhala on documents

Complex-script shaping (Sinhala ligatures/combining marks) is done by the **browser** when
you Print / Save-as-PDF from the structured HTML document templates (`src/documents/`). This
is the only way to guarantee correct Sinhala without a headless render server, and it is a
**structured document, not a screenshot**. The app bundles `Noto Sans Sinhala`
(`public/fonts/`) so shaping is correct even on systems without a Sinhala system font. An
automated server-side PDF service can be added in the cloud phase.

Set how names appear on documents in **Settings → Documents**: English only, Sinhala only,
or English + Sinhala (default).

---

## Architecture

```
UI (features/*, components/*)
  → hooks (TanStack Query / dexie-react-hooks)
    → services/*  (rental, inventory, reminder, return, payment, item, customer, numbering, audit)
      → repositories/* + db/*  (Dexie today; a Supabase adapter later, same shapes)
```

- **All inventory/state changes go through services**, inside a Dexie transaction, and
  always emit an `inventory_movements` row — never a silent numeric edit.
- **State machines** (`src/domain/stateMachines.ts`) enforce legal inventory and rental
  transitions.
- **Reminders are derived, not timer-driven** — the DB is the source of truth, so a closed
  tab never loses a reminder; it is recomputed on next load.

Tech: React + TypeScript + Vite, Tailwind, React Router, TanStack Query, Zustand, Dexie,
Zod, date-fns, html5-qrcode, qrcode/jsbarcode, vite-plugin-pwa, Vitest + Playwright.

Folder map: see `src/` — `app/` (shell, routing, guards), `features/` (one folder per
module), `services/` (business logic), `repositories/` + `db/` (data), `domain/` (types,
permissions, state machines), `lib/` (dates, money, i18n, hashing, csv), `documents/`
(print templates), `components/` (shared UI, camera, QR, ItemName), `tests/`.

---

## Deployment (Vercel)

```bash
npm run build      # outputs dist/
```

Deploy `dist/` as a static site on Vercel (framework preset: **Vite**). Add a rewrite so
client-side routes resolve to `index.html`:

```json
// vercel.json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

No environment variables are required for the local-first build. `.env.example` documents
the variables consumed later by the Supabase cloud phase.

---

## Security notes (interim vs. cloud)

Milestone 1 uses **interim local authentication** (PBKDF2-hashed passwords in IndexedDB) and
keeps ID/damage images private in IndexedDB (never a public URL; ID numbers masked in the
UI). This is **not** a substitute for server-side security. The cloud phase adds HTTPS-only
delivery, **Supabase Auth**, **Row-Level Security** per role, private Storage buckets,
server-side authorization, and keeps the service-role key out of the client entirely.

---

## Backup & recovery (local-first)

- **Export:** Reports → Export CSV for tabular data. A full JSON export/import of the Dexie
  database is a small planned addition.
- Because data is per-browser in Milestone 1, treat each device as its own store. Moving to
  the cloud phase makes Supabase the single system of record with managed backups (note:
  database backups do **not** automatically include uploaded files — Storage is backed up
  separately).

---

## Roadmap (post-Milestone-1)

- **M2 — Depth:** future-dated **reservations** + availability across dates, rental
  extension, equipment swap, deeper maintenance & notification center, audit-log viewer.
- **M3 — Reports & exports:** full report suite with date filters and PDF/Excel export.
- **M4 — Cloud:** Supabase migrations + RLS + Storage, `SupabaseAdapter`, offline **sync
  engine** with conflict resolution, **server** availability re-check for true multi-device
  concurrency, `pg_cron`/Edge reminder job + optional email/SMS/WhatsApp, automated PDF
  service, custom-domain deploy.
- **M5 — Hardening:** full test matrix, security review, performance, docs.

Known Milestone-1 limitations (documented, not hidden): reservations are not yet
future-dated; multi-device availability re-validation requires the server (in-browser
checkout is atomic); out-of-app reminder channels (email/SMS/push) arrive with the cloud
cron.
