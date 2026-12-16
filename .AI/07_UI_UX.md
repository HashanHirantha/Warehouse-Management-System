# 07 – UI / UX

## 1. Principles
- **Scan → Confirm → Save.** At most 3 taps per pallet when labels have QR codes.
- Large targets (≥ 56 px), high contrast, readable in poor warehouse light. Works with gloves.
- **Feedback on every scan**: beep plus vibration, a green flash on success, red with a clear message on error.
- Always show **current context** (session, location) in a sticky header.
- Supports **camera scanning** (any phone) and **hardware scanners** (keyboard-wedge input captured by a hidden focused field).
- Languages: English first; Sinhala/Tamil labels as an option (i18n ready).
- Offline banner: "3 entries waiting to sync".

## 2. Mobile screens (Counter / Operator)
| # | Screen | Key elements |
|---|--------|--------------|
| M1 | Login | Username plus 4–6 digit PIN, device remembered |
| M2 | Home | Big tiles: **Stock Count**, **Move**, **Find**, **Putaway** (role-based) |
| M3 | Select session | Active sessions assigned to me |
| M4 | Select slot | Assigned block opens zoomed in on the **map**; tap a slot, or use the **Block → Row → Column** big-button picker, type a code, or pick from recent. Big **Next slot ▶** button |
| M5 | Slot detail | Code `A-03-07` large with a mini-map highlight; pallets counted here (cards); **+ Add pallet**; **Mark done / Empty** (auto-advances to next slot) |
| M6 | Pallet capture | Step chips: LPN → FG label (QR / 📷 OCR / manual) → Carton barcode |
| M7 | Confirm lines | Product name and code, container + country flag, job, qty stepper, lot/BB (optional), **+ Add line** (mixed), **SAVE** |
| M8 | Find | Search box with results list and mini-map |
| M9 | Move task | Shows "Take P-000123 from A-03-07 → C-01-02" with both slots highlighted on the map; confirm the target by tap |

### M7 wireframe
```
┌──────────────────────────────┐
│ FULL COUNT DEC-26 · A-03-07  │
├──────────────────────────────┤
│ Pallet P-000123  (FG 68134)  │
│ ┌──────────────────────────┐ │
│ │ 70290-01  Magic Fruits.. │ │
│ │ 🇷🇺 RU16-19-26  Job 48    │ │
│ │ Qty  [ – ]   98   [ + ]  │ │
│ │ BB 10-10-2028 PL32425-3  │ │
│ └──────────────────────────┘ │
│ [ + Add another product ]    │
│                              │
│ [        SAVE PALLET       ] │
└──────────────────────────────┘
```

## 3. Desktop screens (Supervisor / Admin)
| # | Screen | Key elements |
|---|--------|--------------|
| D1 | **Live Count Dashboard** | KPI cards (locations done %, pallets, cartons, active counters), **live grid map**, live feed of entries, exceptions panel |
| D2 | Stock explorer | Pivot by Country → Client → Container → Product → Location; filters; Excel export |
| D3 | Warehouse map | Color modes (country/client/fill/expiry/mixed); click cell for detail drawer |
| D4 | Count sessions | Create/assign/start/review/finalize; variance report |
| D5 | Re-arrangement planner | Zone ↔ country allocation, plan preview (before/after), release tasks, progress |
| D6 | **Layout Designer** | Canvas editor (see §3.1 and [05](05_LOCATION_GRID_DESIGN.md)) |
| D7 | Master data | Products/barcodes, clients, containers/jobs; import CSV/Excel; sync status |
| D8 | Users & devices | Roles, PIN reset |
| D9 | Audit & history | Per pallet / location / user timeline |

### D1 layout
```
┌──────────────────────────────────────────────────────────────────┐
│ Session: Full count Dec-26   ● LIVE   72% done   14 counters      │
├───────────────┬───────────────┬──────────────┬───────────────────┤
│ Locations     │ Pallets       │ Cartons      │ Exceptions (5)    │
│ 412 / 570     │ 388           │ 31,204       │ ⚠ dup FG 68134    │
├───────────────┴───────────────┴──────────────┤ ⚠ unknown 7099x   │
│            LIVE GRID MAP (zones A, B, OV)    │ ...               │
│   ■ done  ▣ in progress (name)  □ pending    ├───────────────────┤
│                                              │ Live feed         │
│                                              │ 18:52 Kamal A-03-07│
├──────────────────────────────────────────────┤  +98 70290-01 RU  │
│ By country: RU 14,220 · US 6,100 · ...       │                   │
└──────────────────────────────────────────────┴───────────────────┘
```
- The dashboard can run on a **wall TV** in kiosk mode.

### 3.1 Layout Designer (D6) layout
```
┌──────────────────────────────────────────────────────────────────┐
│ FG Store · Draft v4 (based on v3)  [Undo][Redo]  [Validate] [Publish] │
├──────────┬──────────────────────────────────────────┬────────────────┤
│ PALETTE  │                                        │ PROPERTIES    │
│ ▭ Floor  │        CANVAS (zoom / pan / snap)      │ Block A       │
│   block  │   [background floor-plan image]        │ Rows: 6       │
│ ▯ Rack   │   ▭▭▭▭▭▭   ▭▭▭▭▭▭                    │ Cols: 10      │
│ ▢ Receive│   ▭▭▭▭▭▭   ▭▭▭▭▭▭                    │ Levels: 2     │
│ ▢ Staging│  ════ path ════                       │ Slot 1.2×1.0m │
│ ▢ Overflow│                                      │ Numbering:    │
│ ⛟ Unload/│                                      │  A-RR-CC, L→R │
│   LoadBay│                                      │ Zone: General │
│ ─ Wall   │                                      │ Rotation: 0°  │
│ ● Pillar │                                      │ 120 slots     │
│ ═ Path   │                         [mini-map]   │ (or Bay props │
│ ▧ No-go  │                                      │  when bay sel)│
└──────────┴──────────────────────────────────────────┴────────────────┘
```
- Drag from the palette, then edit in the properties panel. Double-click a block to edit single slots (block/unblock, rename, capacity).
- Selecting an **Unload / Load Bay** switches the right panel to **Bay Properties**: Bay Code, Role (`Unload` / `Load` / `Both`), Wall Edge / Angle, Width (m), Access Type (Production Forklift / Truck / 20ft / 40ft Container / Ramp), Linked Buffer (`RCV-1` / `STG-1`), and Status (`Active` / `Maintenance` / `Blocked`).
- "Zone paint" mode: pick a zone colour and drag across slots.
- Desktop only (mouse + keyboard). Phones get a read-only map.

## 4. Roles
| Role | Can do |
|------|--------|
| ADMIN | Everything, including the layout designer (draft/publish), users, master data, finalize |
| SUPERVISOR | Create/run sessions, review, recount, void, plan moves, reports; **edit layout drafts** (publishing can be limited to ADMIN by a setting) |
| COUNTER | Count, move, find (assigned sessions only) |
| VIEWER | Dashboards, search, reports (read-only), e.g. loading team and management |
