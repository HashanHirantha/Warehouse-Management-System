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
| M4 | Scan location | Full-screen camera viewfinder, "Scan location QR", manual code entry |
| M5 | Location detail | Code `A-03-07` large; pallets counted here (cards); **+ Add pallet**; **Mark done / Empty** |
| M6 | Pallet capture | Step chips: LPN → FG label (QR / 📷 OCR / manual) → Carton barcode |
| M7 | Confirm lines | Product name and code, container + country flag, job, qty stepper, lot/BB (optional), **+ Add line** (mixed), **SAVE** |
| M8 | Find | Search box with results list and mini-map |
| M9 | Move task | Shows "Take P-000123 from A-03-07 → C-01-02"; scan to confirm |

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
| D6 | Layout editor | Zones, rows/cols, block cells, print labels |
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

## 4. Roles
| Role | Can do |
|------|--------|
| ADMIN | Everything, including layout, users, master data, finalize |
| SUPERVISOR | Create/run sessions, review, recount, void, plan moves, reports |
| COUNTER | Count, move, find (assigned sessions only) |
| VIEWER | Dashboards, search, reports (read-only), e.g. loading team and management |
