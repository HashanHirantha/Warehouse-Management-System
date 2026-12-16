# 10 – Roadmap (phased delivery)

> The first goal is to **get the stock count done** with live supervision. Everything else builds on that baseline.

```mermaid
flowchart LR
  P0["Phase 0: Discovery and setup (1 wk)"] --> P1A["Phase 1A: Layout Designer + master data (2–3 wks)"]
  P1A --> P1["Phase 1B: Stock count + live dashboard (3 wks)"]
  P1 --> PILOT["Pilot count in 1 block (1 wk)"]
  PILOT --> P2["Phase 2: Search, moves, smart allocation, country-wise re-arrangement (3 wks)"]
  P2 --> P3["Phase 3: Integration with production and Loading System (2–3 wks)"]
  P3 --> P4["Phase 4: Putaway suggestions, FEFO, cycle counts, analytics (ongoing)"]
```

## Phase 0 – Discovery & foundation (≈1 week)
- [ ] Answer [12_OPEN_QUESTIONS.md](12_OPEN_QUESTIONS.md) with Basilur (labels, masters, IT access).
- [ ] Get sample exports: products + barcodes, containers/jobs, FG pallet list.
- [ ] Measure the store (or get the CAD drawing/photos); agree blocks, aisles and pallet size.
- [ ] Repo scaffold: monorepo, Docker Compose, CI, lint, Prisma schema v1.
- [ ] Test camera scanning of ITF-14 on target phones (distance, lighting).
- [ ] OCR spike on 20+ real FG label photos to measure accuracy.

## Phase 1A – Layout Designer & master data (≈2–3 weeks)
- [ ] Auth (username + PIN), roles.
- [ ] Warehouses CRUD, background floor-plan upload and scaling.
- [ ] **Canvas designer** (react-konva): floor blocks, racks, **customizable unload/load bays** (role Unload/Load/Both, wall/angle, width, access type, linked buffer), receiving/staging/overflow/quarantine, walls, pillars, paths, no-go areas; move/rotate/resize/duplicate, undo/redo, zoom/pan, snap.
- [ ] Slot auto-generation (rows × cols × levels) + numbering rules with preview.
- [ ] Per-slot edit: block/unblock, rename, capacity.
- [ ] Zones (logical) + zone painting.
- [ ] Draft → validate → **publish** versions (location and `dock_bay` rows created/retired in one transaction) + live bay status/role toggle.
- [ ] Read-only live map component (shared by all later screens).
- [ ] Signage sheet PDF (block/row/column numbers) and LPN sticker PDF.
- [ ] Master data import (CSV/XLSX) for products, barcodes, clients, containers, jobs.
- **Exit criteria:** the real Basilur store is drawn and published, and the supervisor confirms the map matches the floor.

## Phase 1B – MVP: Stock Count (≈3 weeks)
- [ ] Scanner component (camera + hardware wedge) and `/scan/resolve`.
- [ ] Count session lifecycle, assign blocks on the map, slot lock/done/empty.
- [ ] Slot selection on the map, Block→Row→Col picker, **Next slot**.
- [ ] Pallet capture: LPN, FG label (manual + OCR), carton barcode, mixed lines, qty stepper.
- [ ] Offline outbox with idempotent sync.
- [ ] **Live dashboard**: KPIs, grid map, feed, exceptions, totals by country/client/container.
- [ ] Recount/void, review, finalize → baseline stock.
- [ ] Excel exports.
- **Exit criteria:** a pilot block counted by 3+ counters at once, dashboard live, accuracy verified by a manual re-check.

## Pilot (≈1 week)
- One block, real users, collect feedback, fix UX friction, then run the **full warehouse count**.

## Phase 2 – Organize (≈3 weeks)
- [ ] "Where is" search (container/client/product/pallet).
- [ ] Move / split / merge pallets, move-all-from-location.
- [ ] Zone ↔ country/client allocation by painting zones on the map.
- [ ] **Smart allocation engine** (rule-based scoring, editable weights) + slot reservations.
- [ ] Re-arrangement planner, move tasks, progress tracking.
- [ ] Warehouse map color modes (country, client, mixed, fill).

## Phase 3 – Integrate (≈2–3 weeks)
- [ ] Sync masters automatically from the production/loading system.
- [ ] FG pallet lookup by pallet number (no OCR needed).
- [ ] Propose a **QR on the FG label** (QA/DOC/025) to the production team.
- [ ] Pick lists per container; pallet status RESERVED → STAGED → LOADED → DISPATCHED; dispatch deduction (from Loading System events or WMS dispatch scan).

## Phase 4 – Optimize (ongoing)
- [ ] Putaway suggestion tuning (travel distance, unload/load bay proximity for incoming transfers and containers due soon).
- [ ] Best-before / FEFO alerts, expired-stock report (e.g., the 2023 B-Before cartons in the samples).
- [ ] Cycle-count scheduling, accuracy KPIs.
- [ ] Space utilization and aging analytics.
- [ ] Optional native app / Zebra DataWedge integration.

## Team (suggested minimum)
- 1 full-stack developer (you), with AI assistance
- 1 Basilur warehouse supervisor as product owner and tester
- Basilur IT contact for integration and network/HTTPS
