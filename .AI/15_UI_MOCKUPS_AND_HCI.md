# 15 – UI Mockups & HCI Design Specification

High-resolution visual UI mockups for **Basilur WMS** live in [`ui-mockups/`](ui-mockups).
Every screen is built for **warehouse clarity** — minimal learning curve (< 15 minutes for new floor staff), high contrast for dim warehouse lighting, and zero unnecessary clutter.

---

## 1. Visual Design System

| Token | Value | Purpose |
|-------|-------|---------|
| Canvas background | `#F8FAFC` | Calm, low-glare neutral surface |
| Card surface | `#FFFFFF` + `1px solid #E2E8F0` | Crisp Gestalt grouping |
| Primary brand | `#1B5E3A` (Basilur tea green) | Primary CTAs, active navigation, brand identity |
| Available / Done | `#10B981` + ✓ icon | Dual-coded (color + icon) for colorblind safety |
| Active / Selected | `#2563EB` + pin/outline | Active slot, live counters, search matches |
| Warning / Recount / Split | `#F59E0B` + ⚠ icon | Exceptions, mixed pallets, pending review |
| Blocked / Pillar | `#475569` (dark slate) | Non-allocatable slots |
| Typography | `Inter` / `Plus Jakarta Sans` (tabular numerals) | Clear code & quantity legibility (`A-03-07`, `98`) |
| Touch targets (mobile) | ≥ `56 px` height (`72–120 px` for primary tiles) | Glove-friendly, zero mis-taps |

---

## 2. HCI Principles Applied Across the System

1. **Fitts's Law** — Primary actions (`COUNT SLOT`, `SAVE PALLET`, `Publish Layout`, `− / +` steppers) are oversized and anchored in the natural **bottom thumb zone** on mobile or top-right action bar on desktop.
2. **Hick's Law** — One core decision per screen. Mobile Home has only **4 huge tiles**; counting flows strictly as **Slot → Scan → Confirm/Save** (3 steps).
3. **Visibility of System Status (Nielsen #1)** — Always-visible `● LIVE` pill, sync status (`Online · Synced`), sticky slot breadcrumb (`Slot A-03-07`), and live step progress (`1. Slot ✓ · 2. Scan · 3. Save`).
4. **Match Between System & Real World (Nielsen #2)** — Top-down 2D warehouse floor maps mirror real doors, forklift aisles, pillars, blocks, and country flags; uses Basilur's real container codes (`RU16-19-26`), product codes (`72881`), and FG labels (`#68134`).
5. **Recognition Rather Than Recall (Nielsen #6)** — No memorized location codes or manual location scanning: floor staff visually tap the slot on the map, or tap `Next Slot ▶`. Search highlights exact slots on the floor map with pins.
6. **Error Prevention & Recovery (Nielsen #5 & #3)** — Dedicated `Validate` step + `Undo / Redo` in the Layout Designer; OCR fields always show a confirmation screen with `✓ Verified` badges before saving; pillars/paths can never accept pallets; exceptions (`Duplicate FG`, `Expired Lot 2023`) surface live for supervisors.
7. **Dual Coding & Accessibility** — Never rely on color alone: pair colors with icons (✓, ⚠, pins), diagonal hatching (mixed pallets), and plain text labels at WCAG AA/AAA contrast.

---

## 3. Screen-by-Screen Gallery

### Desktop 1 — Visual Warehouse Layout Designer (`D6`)
![Visual Warehouse Layout Designer](ui-mockups/01_layout_designer.jpg)
- **Role:** Admin / Supervisor
- **Purpose:** Draw the store manually (no location QR scanning). Drag floor blocks, racks, customizable bays (same bays for receiving & sending; add/remove any count), staging areas, overflow areas, forklift paths, and pillars onto a scaled grid, configure rows × cols × stack levels, preview generated codes (`A-02-04`), validate, and publish a version.
- **HCI highlights:** Direct manipulation canvas with rulers and zoom; `Undo/Redo` and `Validate` before `Publish Layout` prevent accidental destructive edits; non-storage elements (bays, paths, pillars) are visually distinct from pallet slots.

---

### Desktop 1B — Customizable Bays: Add / Remove Unified Receiving & Sending Bays (`D6`)
![Customizable Receiving and Sending Bays](ui-mockups/07_customizable_bays.jpg)
- **Role:** Admin / Supervisor
- **Purpose:** Add or remove bays per warehouse as physical stores change — using **unified bays** where every bay handles both receiving (inbound) and sending (outbound).
- **HCI highlights:** Single **`Bay (In / Out)`** tool keeps the palette uncluttered (Hick's Law); bidirectional arrows (`↕`) communicate unified receiving & sending instantly; prominent **`+ Add Bay`** at top-right and separated **`Remove Bay`** at the bottom (with live `"3 Active Bays in Store"` count) prevent accidental deletion while making bay count adjustments effortless.

---

### Desktop 2 — Live Stock Count Supervisor Dashboard (`D1`)
![Supervisor Live Stock Count Dashboard](ui-mockups/02_live_count_dashboard.jpg)
- **Role:** Supervisor / Management (desktop or wall TV kiosk mode)
- **Purpose:** Real-time visibility across multiple concurrent floor counters during a stock count.
- **HCI highlights:** 4 scannable top KPI cards (`412 / 570`, `388 pallets`, `31,204 cartons`, `3 exceptions`); live floor map showing counter name badges (`Kamal`, `Nimal`) directly on active cells; dedicated `Needs Review` card separates exceptions (`Duplicate FG #68134`, `Expired Lot 2023`) from the scrolling `Live Activity Feed`.

---

### Desktop 3 — Find Stock & Visual Map (`D2 / D3`)
![Find Stock and Visual Warehouse Map](ui-mockups/03_stock_search_map.jpg)
- **Role:** Supervisor / Loading Team / Viewer
- **Purpose:** Answer *"Where is client container `RU16-19-26` right now?"* in under 2 seconds.
- **HCI highlights:** Prominent search bar + single-click filter chips (`Country: Russia`, `Mixed Pallets`, `Expiry Risk`); matching slots glow royal blue with pins on the floor map; clicking any slot opens a clean right-hand drawer without losing map context (spatial continuity).

---

### Desktop 4 — Country-Wise Re-Arrangement Planner (`D5`)
![Country-Wise Re-Arrangement Planner](ui-mockups/04_country_rearrangement_planner.jpg)
- **Role:** Supervisor / Warehouse Manager
- **Purpose:** Organize messy/mixed post-count stock into clean country zones (`Russia`, `USA`, `EU`) with prioritized forklift move tasks.
- **HCI highlights:** Side-by-side **BEFORE (Mixed) → AFTER (Country-Wise)** visual comparison makes the impact obvious at a glance (`38% → 96%`); mixed pallets are surfaced at the top of the queue with an amber `Split First` tag before standard moves.

---

### Mobile 1 — Floor Home & Map Slot Picker (`M2 + M4`)
![Mobile Home and Map Slot Picker](ui-mockups/05_mobile_home_and_slot_picker.jpg)
- **Role:** Warehouse Counter / Operator (Android phone / rugged handheld)
- **Purpose:** Zero-confusion entry point and visual slot selection without scanning location barcodes.
- **HCI highlights:** 2×2 oversized tiles (Hick's + Fitts's Law) with clear online status (`Kamal · Online`); zoomed-in Block A grid with row/col headers (`R1–R4`, `C1–C6`), green checkmarks on completed slots, optional `Row / Col Picker` tab, and huge bottom thumb-zone `COUNT SLOT A-03-07` + `Next Slot ▶` buttons.

---

### Mobile 2 — Camera Scan & Confirm Pallet Count (`M6 + M7`)
![Mobile Scan Carton and Confirm Pallet Count](ui-mockups/06_mobile_scan_and_confirm_count.jpg)
- **Role:** Warehouse Counter / Operator
- **Purpose:** Fast 3-step pallet recording (`Slot → Scan → Save`), including mixed pallets and camera OCR for text-only Finish Good labels.
- **HCI highlights:** Focused camera viewfinder with clear green reticle lock and instant toast feedback (`✓ Product Found · 72881`); prominent `Read FG Label (Camera OCR)` + `Enter Manually` fallback; giant `− [ 98 ] +` stepper prevents keypad typos; dedicated `+ Add Mixed Product` button supports multi-client pallets cleanly; full-width `✓ SAVE PALLET` button sits directly under the thumb.
