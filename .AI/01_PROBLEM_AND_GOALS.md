# 01 – Problem & Goals

## 1. Context
- **Basilur Tea Export (Pvt) Ltd**, Mulleriyawa North, Angoda, Sri Lanka, makes tea **for specific export clients** (e.g., Russian clients).
- Production is **order/client based**: an order is linked to a **Container number** (e.g., `RU16-19-26`, `US10-10-26`) and a **Job number**.
- Production already has a system that:
  - prints **Finish Good Product Identification Labels** (QA/DOC/025) per pallet,
  - puts item codes, ITF-14 barcodes, batch and best-before labels on cartons,
  - runs a **Loading System / Loader Dashboard** (`http://192.168.100.77:3030/loader`) that checks cartons by barcode while a container is loaded.
- Finished goods go to the **finished-goods store (warehouse)**.

## 2. Problem
1. The store is **messy**. Nobody knows **which location** holds a given client's or container's products.
2. Pallets of **different clients/products are mixed** in the same place, sometimes on the same pallet.
3. When space runs out, products go to **other/temporary areas**, and those areas are not tracked.
4. There is **no reliable stock figure** per client/container/product/location, so loading teams search by hand. That costs time and leads to wrong or short loading.

## 3. Proposed solution (from the client brief)
1. An Admin/Supervisor **designs the store manually** in a visual **Layout Designer** (floor blocks of rows × columns, racks, **customizable bays** — same bays for receiving & sending, add/remove any count per warehouse — staging areas, forklift paths, and overflow areas). The layout is re-configurable per warehouse with version history.
2. Run a **stock count**: pick the slot on the designed map (no location scanning), scan the carton barcode and pallet label, enter quantity, all **per client/container**.
3. **Multiple supervisors/counters** work at the same time and the **web dashboard updates live**.
4. After the count, **re-arrange pallets country-wise** (and client/container-wise).
5. Keep the warehouse tidy afterwards with putaway, move and dispatch tracking.

## 4. Goals
| Goal | Measure of success |
|------|--------------------|
| Find any client's product fast | Search by container/client/product returns locations in < 2 s; physical find < 2 min |
| Accurate stock | Count accuracy ≥ 99% on audited locations |
| Fast counting | ≤ 15 s per pallet entry (pick slot on map once, then scan pallet, confirm qty) |
| Live visibility | Dashboard reflects an entry in < 2 s |
| Easy to use | New counter trained in < 15 minutes; big buttons, few typed fields |
| Organized storage | After re-arrangement, ≥ 90% of pallets sit in their country/client zone |

## 5. Scope
### In scope (MVP → Phase 2)
- **Visual Warehouse Layout Designer** (blocks, racks, **customizable bays** with add/remove bay count for receiving & sending, staging areas, paths, overflow areas, auto-generated pallet-slot grid, draft/publish versions)
- Master data: products, clients, countries, containers/jobs (import from the production system or CSV)
- Stock count sessions with multiple concurrent users and live dashboard
- Pallet identity (LPN), mixed-pallet support
- Search / "where is my stock" (list + interactive map)
- Moves/relocations, smart slot allocation suggestions, and country-wise re-arrangement plan
- Reports and Excel export

### Later
- Integration with the Loading System (pick lists, auto-deduct on loading)
- FEFO / best-before alerts
- Putaway optimization (travel distance, bay proximity), warehouse map analytics
- Native app, if the PWA is not enough

### Out of scope
- Production planning, QA, accounting/ERP, invoicing
