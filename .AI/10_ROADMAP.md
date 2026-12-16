# 10 – Roadmap (phased delivery)

> The first goal is to **get the stock count done** with live supervision. Everything else builds on that baseline.

```mermaid
flowchart LR
  P0["Phase 0: Discovery and setup (1 wk)"] --> P1["Phase 1: MVP stock count + live dashboard (3–4 wks)"]
  P1 --> PILOT["Pilot count in 1 zone (1 wk)"]
  PILOT --> P2["Phase 2: Search, moves, country-wise re-arrangement (3 wks)"]
  P2 --> P3["Phase 3: Integration with production and Loading System (2–3 wks)"]
  P3 --> P4["Phase 4: Putaway suggestions, FEFO, cycle counts, analytics (ongoing)"]
```

## Phase 0 – Discovery & foundation (≈1 week)
- [ ] Answer [12_OPEN_QUESTIONS.md](12_OPEN_QUESTIONS.md) with Basilur (labels, masters, IT access).
- [ ] Get sample exports: products + barcodes, containers/jobs, FG pallet list.
- [ ] Measure warehouse; agree zones and pallet size; draw the grid.
- [ ] Repo scaffold: monorepo, Docker Compose, CI, lint, Prisma schema v1.
- [ ] Test camera scanning of ITF-14 on target phones (distance, lighting).
- [ ] OCR spike on 20+ real FG label photos to measure accuracy.

## Phase 1 – MVP: Stock Count (≈3–4 weeks)
- [ ] Auth (username + PIN), roles.
- [ ] Admin: zones and grid generation, location QR label PDF, LPN label PDF.
- [ ] Master data import (CSV/XLSX) for products, barcodes, clients, containers, jobs.
- [ ] Scanner component (camera + hardware wedge) and `/scan/resolve`.
- [ ] Count session lifecycle, assignments, location lock/done/empty.
- [ ] Pallet capture: LPN, FG label (manual + OCR), carton barcode, mixed lines, qty stepper.
- [ ] Offline outbox with idempotent sync.
- [ ] **Live dashboard**: KPIs, grid map, feed, exceptions, totals by country/client/container.
- [ ] Recount/void, review, finalize → baseline stock.
- [ ] Excel exports.
- **Exit criteria:** a pilot zone counted by 3+ counters at once, dashboard live, accuracy verified by a manual re-check.

## Pilot (≈1 week)
- One zone, real users, collect feedback, fix UX friction, then run the **full warehouse count**.

## Phase 2 – Organize (≈3 weeks)
- [ ] "Where is" search (container/client/product/pallet).
- [ ] Move / split / merge pallets, move-all-from-location.
- [ ] Zone ↔ country/client allocation UI.
- [ ] Re-arrangement planner, move tasks, progress tracking.
- [ ] Warehouse map color modes (country, client, mixed, fill).

## Phase 3 – Integrate (≈2–3 weeks)
- [ ] Sync masters automatically from the production/loading system.
- [ ] FG pallet lookup by pallet number (no OCR needed).
- [ ] Propose a **QR on the FG label** (QA/DOC/025) to the production team.
- [ ] Pick lists per container; dispatch deduction (from Loading System events or WMS dispatch scan).

## Phase 4 – Optimize (ongoing)
- [ ] Putaway location suggestions.
- [ ] Best-before / FEFO alerts, expired-stock report (e.g., the 2023 B-Before cartons in the samples).
- [ ] Cycle-count scheduling, accuracy KPIs.
- [ ] Space utilization and aging analytics.
- [ ] Optional native app / Zebra DataWedge integration.

## Team (suggested minimum)
- 1 full-stack developer (you), with AI assistance
- 1 Basilur warehouse supervisor as product owner and tester
- Basilur IT contact for integration and network/HTTPS
