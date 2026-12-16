# 14 – Reference Repo Notes (desh2001/Warehouse-Management-System)

Source: https://github.com/desh2001/Warehouse-Management-System (checked 2026-12-16).
The repo holds **only a README**: a concept/architecture write-up for a "SmartWMS" with no code. Below is what we **adopt**, **adapt** for Basilur, or **defer**.

## 1. Adopted as-is
| Idea from reference | Where in our docs |
|---------------------|-------------------|
| **Visual warehouse layout designer** (drag/drop, zones, doors, paths, resize, zoom/pan, layout versions) | [05](05_LOCATION_GRID_DESIGN.md), [07 §3.1](07_UI_UX.md) |
| **Automatic slot generation** (rows × cols × levels) with configurable numbering | [05 §3–4](05_LOCATION_GRID_DESIGN.md) |
| **Paths/doors separated from storage slots** (never allocatable) | [05 §1](05_LOCATION_GRID_DESIGN.md), [04 rule 7](04_DATA_MODEL.md) |
| **Layout geometry kept separate from operational location data** | [05 §5](05_LOCATION_GRID_DESIGN.md), [04](04_DATA_MODEL.md) |
| Country is a **configurable zone attribute**, not fixed to the building | [05 §2](05_LOCATION_GRID_DESIGN.md) |
| **Rule-based allocation engine** with editable weights (country 40, customer 25, order 20, job 10, proximity) | [06 §3.1](06_WORKFLOWS.md), `allocation_rule` in [04](04_DATA_MODEL.md) |
| **Slot reservation** (no two users take the same slot) | `slot_reservation` in [04](04_DATA_MODEL.md), `/reservations` in [08](08_API_AND_REALTIME.md) |
| **Pallet status lifecycle** with validated transitions | [04 §3](04_DATA_MODEL.md) |
| Movement history table (who/from/to/when) | `stock_movement` in [04](04_DATA_MODEL.md) |
| Map colours: green available, red occupied, yellow reserved, grey blocked, blue selected | [05 §7](05_LOCATION_GRID_DESIGN.md) |
| Modular monolith, React + TS, NestJS, PostgreSQL, Prisma, Konva, ZXing, Socket.IO, Docker | [03](03_ARCHITECTURE.md), [09](09_TECH_STACK.md) |
| Never delete a warehouse or slot holding stock | [04 rules](04_DATA_MODEL.md) |

## 2. Adapted for Basilur
| Reference assumption | Basilur reality | Our adaptation |
|----------------------|-----------------|----------------|
| One pallet code `UK-C102-ORD25001-JOB0085` with all info | FG label is **text** with `Pallet No`, `Cont# RU16-19-26`, `Job# 48`, `Product`, `Qty`; no barcode | OCR/manual + our **LPN sticker**; ask production for a QR. Country = `Cont#` prefix |
| Order and container are separate | `Cont#` acts as the **order/shipment key** shared with the Loader Dashboard | `container_order` entity keyed by `Cont#` |
| Pallet = one order | Pallets can be **mixed** (several clients/products) | `pallet_line` table, mixed flag, split during re-arrangement |
| Container loading done inside WMS | Basilur already has a **Loading System** (`:3030/loader`) | Integrate (pick lists, statuses); don't rebuild loading |
| Starts from registering new pallets | The store is **already full and messy** | **Stock count first** (Phase 1B), then putaway/allocation |
| Racks/aisles hierarchy is primary | Mostly **floor-stacked pallets** (to confirm) | Floor blocks are first-class; racks optional |

## 3. Deferred (later phases)
- Forklift route optimization
- Shipping-line integrations
- Multi-site management dashboards
- Advanced notifications

## 4. Our additions (not in the reference)
- **Live multi-user stock count** with slot locks, exceptions and real-time dashboard
- **Offline outbox** for weak warehouse Wi-Fi
- **Ledger-based stock** (immutable movements) and count finalization with variances
- **FEFO / best-before** tracking (expired 2023 stock seen in samples)
- **Background floor-plan tracing** and printable floor **signage** that matches the map
