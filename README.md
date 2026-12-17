# Basilur Tea — Warehouse Management System (WMS)

Full-stack **Node.js + TypeScript** monorepo built for Basilur Tea Export (Pvt) Ltd, grounded in Software Engineering best practices, global CSS design tokens, and HCI principles.

## Monorepo Architecture

```
/
├─ packages/shared/   # Shared Zod schemas, GS1 ITF-14 & QA/DOC/025 parsers, layout slot generator, smart allocation & country-wise rearrangement algorithms
├─ apps/api/          # Node.js Express + TypeScript + Prisma ORM + Socket.IO real-time backend
├─ apps/web/          # React 18 + Vite + TypeScript frontend with pure Global CSS Design System (src/styles/)
├─ infra/             # On-prem Docker Compose (PostgreSQL, Redis, Caddy HTTPS for LAN camera scanning)
└─ .AI/               # Complete architecture docs, sample carton/label photos & HCI UI mockups
```

## Key Features
- **Visual Warehouse Layout Designer** — Draw stores manually (no location QR scanning), auto-generate pallet slots (`LTR`/`RTL`/`SNAKE`), mark pillars/blocked cells, add/remove **unified Receiving & Sending Bays** (`BAY-1`, `BAY-2`, `BAY-3`…) on any wall, validate, and publish versions without breaking stock history.
- **Supervisor Live Stock Count Dashboard** — Real-time Socket.IO updates across concurrent floor counters, KPI progress, live floor map with counter badges, country totals, exception alerts (duplicate FG labels, expired 2023 lots), and Excel export.
- **Find Stock & Smart Allocation** — Search by container (`RU16-19-26`), client, product, ITF-14 barcode, or pallet; inspect slot details; relocate with rule-based smart suggestions; split mixed-client pallets.
- **Country-Wise Re-Arrangement Planner** — Side-by-side **Before (Mixed) → After (Country-Wise)** floor map comparison, mixed-pallet split-first tasks, and executable forklift move queue.
- **Mobile Floor Counter PWA Mode** — Glove-friendly 4-tile home, visual map slot picker + Row/Col quick picker + `Next Slot`, `@zxing/browser` camera & laser-wedge barcode scanner, Finish Good label OCR parser, giant `− / +` quantity stepper, mixed-pallet support, and offline sync outbox.

## Quick Start (Local Node.js)

```bash
pnpm install
pnpm db:setup
pnpm dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000`
- **Demo Accounts (PIN `1234`):** `admin` (S. Perera), `supervisor` (N. Silva), `kamal` (Counter), `viewer` (Loading Team)

## Tests & Build

```bash
pnpm test
pnpm build
```
