# 05 – Warehouse Layout Designer & Location Grid

> **Decision (client, 2026-12-16):** Pallet locations are **not created by scanning**. An **Administrator/Supervisor designs the store manually** in a **visual layout designer** in the web app. The published layout produces the pallet-slot grid that counting, search and moves use.
> Inspired by the reference concept: https://github.com/desh2001/Warehouse-Management-System (see [14_REFERENCE_REPO_NOTES.md](14_REFERENCE_REPO_NOTES.md)).

## 1. Concept
The admin draws a **top-down floor plan** of the store on a canvas:
- **Storage elements** become **pallet slots (locations)**: floor blocks and racks.
- **Non-storage elements** are for drawing and navigation only and can **never** hold a pallet: walls, pillars, **customizable unload/load bays**, pedestrian doors, forklift paths, walkways, office, restricted areas.
- **Special areas**: receiving buffer (paired with an unload bay), dispatch staging (paired with a load bay), overflow/temporary, quarantine/damaged. These are storage/buffer cells, clearly flagged by type.

```
 ┌───────────────────────────────── Basilur FG Store (published v4) ───────────────────────────────┐
 │          [LOAD BAY L1 ↑]                  [LOAD BAY L2 ↑]                                       │
 │            STG-1 ▭▭▭▭                       STG-2 ▭▭▭▭                                          │
 │ ╔═══════ ════════════════════════ forklift path ═════════════════════════════════════════════   │
 │ ║UNLOAD  [RCV-1]   Block A (6×10)          ║   Block B (6×10)           ║   Rack R1 (12×3)      │
 │ ║BAY U1→ ▭▭▭       ▭▭▭▭▭▭▭▭▭▭             ║   ▭▭▭▭▭▭▭▭▭▭              ║   ▯▯▯▯▯▯▯▯▯▯▯▯        │
 │ ║                  ▭▭▭■▭▭▭▭▭▭  ■=A-02-04  ║   ▭▭▭▭▭ ● ▭▭▭▭ ●=pillar    ║   ▯▯▯▯▯▯▯▯▯▯▯▯        │
 │ ╚════════════════════════════════════════════════════════════════════════════════════════════   │
 │  OVERFLOW OV (4×6)        QUARANTINE Q (2×3)         [OFFICE]           [DUAL BAY D1 ↕]         │
 └─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## 2. Hierarchy (flexible, not every level is mandatory)
`Site → Warehouse (store/building) → Zone (logical, e.g. "Russia") → Storage Block / Rack → Row/Bay → Column/Position → Level → Slot`

- **Floor block** (Basilur's main case): rows × columns of pallet positions, optional stack levels (pallet-on-pallet).
- **Rack**: bays × levels × positions per level.
- **Zone** is a **logical tag** (country/client allocation, colour), **not** geometry. Blocks or single slots can be assigned to zones and re-assigned at any time. Country is a configurable zone attribute, never hard-wired to the building.
- **Another building/temporary area** = another **Warehouse** (or an Overflow block) with its own small layout.

## 3. Designer features
| Feature | Details |
|---------|---------|
| Warehouse setup | Name, code, floor size (m), default pallet footprint (1.2 × 1.0 m, confirm), grid snap (0.1 m) |
| Background trace | Upload a floor photo/CAD/PDF image, scale it, and trace over it |
| Draw structure | Walls/outline, pillars, pedestrian doors, forklift paths, walkways, office, restricted areas |
| **Unload / Load bays** | Add/remove any number of bays on **any wall** (N/S/E/W or custom angle); set **role** (`Unload`, `Load`, `Both`), code/name, width, vehicle/access type (production forklift, 20ft/40ft container, truck, ramp), **linked receiving/staging buffer**, and status (`Active`/`Maintenance`/`Blocked`) |
| Add floor block | Drag onto canvas → set **rows, columns, stack levels**, slot size, gap, rotation |
| Add rack | Bays, levels, positions per level, orientation |
| Auto slot generation | Rows × cols × levels creates all slots at once (e.g., 6 × 10 × 2 = 120 slots) |
| Numbering rules | Block prefix (`A`), row/col start number, direction (L→R, R→L, snake), zero-padding, row letters vs numbers. Preview before applying |
| Edit | Move, rotate, resize (add/remove rows/cols or resize bays), duplicate, copy/paste, align, multi-select, undo/redo |
| Per-slot edit | Block/unblock (pillar, damaged floor), rename, capacity (pallets), max stack, type (normal/receiving/staging/overflow/quarantine) |
| Zones | Paint blocks/slots into zones; set zone colour and allocation (country/client/container) |
| Navigation | Zoom, pan, mini-map, search a slot code, fit-to-screen |
| Validation | No slot overlapping a path/bay/door/wall; unique codes; can't remove slots that hold stock or bays with active loading |
| Versioning | **Draft → Publish**. Operations always use the **published** version. Every publish keeps history |
| Print (optional) | Printable signage sheet (block names, row/column numbers) for floor painting or wall signs |

## 4. Location code convention (generated, editable)
`<BLOCK>-<ROW 2d>-<COL 2d>[-<LEVEL>]`
- `A-02-04`: block A, row 2, column 4 (floor, level 1 implied)
- `A-02-04-2`: same position, 2nd stacked pallet
- `R1-03-07-3`: rack R1, bay 3, position 7, level 3
- `OV-01-05`: overflow, `Q-01-02`: quarantine, `RCV-1-02`: receiving buffer (by unload bay), `STG-1-03`: dispatch staging lane 1 slot 3
- Bays use clear directional codes, editable per warehouse: `UNLOAD-U1`, `LOAD-L1`, `BAY-D1` (dual).

## 4.1 Customizable Unload & Load Bays (multi-warehouse ready)
Warehouses change over time — Basilur may renovate bays, repurpose an unload bay as a load bay, or bring a temporary overflow building online with a single forklift entrance. Therefore **bays are never hardcoded**:
1. **Per-warehouse configuration:** Each warehouse defines its own bays (0 to many) directly inside the Layout Designer.
2. **Customizable role:** Switch any bay between `UNLOAD` (inbound from production/trucks), `LOAD` (outbound containers), or `BOTH` (dual-purpose) in the Bay Properties panel.
3. **Any wall, any size:** Drag onto North, South, East, West walls or interior transfer openings; set width (e.g., 3 m forklift gate vs. 4.5 m container dock) and access type (`PRODUCTION_TRANSFER`, `TRUCK`, `CONTAINER_20FT`, `CONTAINER_40FT`, `RAMP`).
4. **Optional linked buffer/staging:** Link an unload bay to a receiving buffer (`RCV-1`) and a load bay to a dispatch staging lane (`STG-1`) so putaway and pick tasks know where pallets enter and leave.
5. **Operational state & safety:** Mark a bay `MAINTENANCE` or `BLOCKED` without editing the floor plan; bays never generate pallet storage slots and cannot be retired while an active container/transfer is assigned.

The **location ID is permanent**; the code is a label. If a code is renamed, its history is kept.

## 5. Geometry vs. operational data (key design rule)
- **Geometry** (x, y, width, height, rotation, element type) lives in the **layout version** as `layout_element` rows.
- **Operational locations** (`location`: id, code, status, capacity, zone) are separate and reference their block plus row/col/level.
- Moving or rotating a block on the canvas **does not** change location identity or pallet history.
- Publishing a new version:
  - new slots → new `location` rows;
  - removed slots → `RETIRED` (allowed only if empty);
  - moved slots → same `location`, new geometry.

## 6. How staff know "which slot am I standing at?" (no location scanning)
1. **Floor marking / signs** generated from the layout: block letter on a wall/pillar sign, row numbers and column numbers along the block edges (like a car park). Cheap and very effective.
2. In the app, the counter **taps the slot on the map** (zoomable, same picture as the real floor) or uses the **quick picker** (Block → Row → Column big buttons) or types the code.
3. **"Next slot" button** auto-advances along the row (A-02-04 → A-02-05), so counting a block is fast.
4. *(Optional later)* QR signs per row/block can be added without changing the design, because the scan-resolver already supports `LOC:` codes.

## 7. Map view modes (used everywhere after publishing)
| Mode | Colours |
|------|---------|
| Occupancy | Green available · Red occupied · Yellow reserved · Grey blocked · Blue selected |
| Country / client / container | Colour per country (flag legend), hatched = mixed pallet |
| Count progress | Pending / in progress (counter name) / done / recount |
| Expiry risk | Best-before soon / expired |
| Zone allocation | Zone colours and "wrong-zone" pallets highlighted |
Click a slot to open a drawer with its pallets, lines (product, container, qty), last count and history. Click an empty slot to allocate a pallet.

## 8. One-time setup procedure
1. Measure the store (or get the CAD drawing) and photograph it.
2. In the designer: set floor size, upload the background, draw walls, pillars, **unload/load bays** (with role & access type) and paths.
3. Add blocks/racks, set rows × cols × levels and numbering, then preview the codes.
4. Mark blocked cells; add receiving buffers (by unload bays), dispatch staging (by load bays), overflow and quarantine areas.
5. Create zones (initially just "General"; country zones come after the first count).
6. **Publish v1.**
7. Mark the floor/walls with block, row and column numbers (signage sheet).
8. Walk-test: a supervisor checks 10–20 random slots on the map against the real floor.
