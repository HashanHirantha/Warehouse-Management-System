# Basilur WMS – Project Knowledge Base (`.AI/`)

This folder is the **single source of truth** for planning the Basilur Tea warehouse management system (WMS).
Humans and AI coding assistants should read it before writing code.

| # | Document | Purpose |
|---|----------|---------|
| 01 | [01_PROBLEM_AND_GOALS.md](01_PROBLEM_AND_GOALS.md) | Business problem, goals, scope, success metrics |
| 02 | [02_LABEL_AND_BARCODE_ANALYSIS.md](02_LABEL_AND_BARCODE_ANALYSIS.md) | What the sample photos tell us about labels and barcodes, plus the identification strategy |
| 03 | [03_ARCHITECTURE.md](03_ARCHITECTURE.md) | System architecture, components, deployment |
| 04 | [04_DATA_MODEL.md](04_DATA_MODEL.md) | Entities, ERD, key rules |
| 05 | [05_LOCATION_GRID_DESIGN.md](05_LOCATION_GRID_DESIGN.md) | Warehouse grid, pallet slots, flexible and overflow locations |
| 06 | [06_WORKFLOWS.md](06_WORKFLOWS.md) | Stock count, putaway, move, country-wise re-arrangement, dispatch |
| 07 | [07_UI_UX.md](07_UI_UX.md) | Mobile scanner screens and supervisor live dashboard |
| 08 | [08_API_AND_REALTIME.md](08_API_AND_REALTIME.md) | REST endpoints, WebSocket events, offline sync |
| 09 | [09_TECH_STACK.md](09_TECH_STACK.md) | Chosen technologies and why |
| 10 | [10_ROADMAP.md](10_ROADMAP.md) | Phased delivery plan (MVP first) |
| 11 | [11_SUGGESTIONS_AND_RISKS.md](11_SUGGESTIONS_AND_RISKS.md) | Recommendations, risks, mitigations |
| 12 | [12_OPEN_QUESTIONS.md](12_OPEN_QUESTIONS.md) | Questions to confirm with Basilur before/while building |
| 13 | [13_CODING_CONVENTIONS.md](13_CODING_CONVENTIONS.md) | Repo layout and coding rules for developers and AI assistants |

`samples/` holds the reference photos of real cartons, labels and the existing Loader Dashboard.

## One-paragraph summary
Production already labels every carton and pallet (item code, ITF-14 barcode, Finish Good label with **Pallet No / Container# / Job# / Product / Qty**, batch and best-before labels). What's missing is **where** each pallet sits in the warehouse. We will build a **mobile-first web app (PWA)**. Counters scan a **location QR** (grid cell such as `A-03-07`), then the **carton barcode** and the **Finish Good label** (by OCR or a new QR), and confirm the quantity. Every entry shows up **live** on a supervisor dashboard (grid heat-map plus per-client/country/container totals). After the first full stock count, the system plans a **country-wise re-arrangement** of pallets and then keeps the stock current through putaway, move and dispatch transactions.
