# 06 – Workflows

## 1. Initial stock count (MVP – the first priority)

### 1.1 Preparation (Admin/Supervisor)
1. **Design the store in the Layout Designer** (blocks, rows × columns, **customizable unload/load bays**, receiving/staging buffers, paths, overflow areas) and **publish** it. See [05](05_LOCATION_GRID_DESIGN.md).
2. Mark block names and row/column numbers on the floor or walls (signage sheet from the designer).
3. Import master data: products and barcodes, clients, containers/jobs (from the production/loading system or Excel).
4. Pre-print a roll of **pallet LPN stickers** (`P-000001…`).
5. Create a **Count Session** (type `FULL`), assign **blocks/areas on the map** to counters/teams, then **Start**.

### 1.2 Counter flow (mobile)
```mermaid
flowchart TD
  A["SELECT SLOT: tap on map / Block→Row→Col picker / type code / Next slot"] --> B{"Slot locked by someone else?"}
  B -- yes --> B1["Show who is counting; pick another"] --> A
  B -- no --> C["Location screen: pallets counted here so far"]
  C --> D{"Pallet has WMS LPN?"}
  D -- yes --> E["Scan LPN → existing lines pre-filled"]
  D -- no --> F["Stick new LPN, scan it"]
  F --> G["Capture FG label: QR, OCR photo, or manual pick"]
  G --> H["Scan carton ITF-14 → confirm product"]
  E --> I["Confirm/adjust lines: product, container (client), job, qty"]
  H --> I
  I --> J{"Mixed pallet?"}
  J -- yes --> K["+ Add line → scan next carton/label"] --> I
  J -- no --> L["SAVE → live to dashboard"]
  L --> M{"More pallets here?"}
  M -- yes --> D
  M -- no --> N["Mark slot DONE (or EMPTY) → auto-advance to next slot"] --> A
```
- **Slot selection without scanning**: the counter's assigned block opens zoomed in. Tapping a slot selects it, and **"Next slot"** walks the row in numbering order. The selected slot is highlighted so the counter can check it against the floor signs.
- **Qty**: pre-filled from the FG label `Qty`. The user confirms or edits it with a big +/- stepper or keypad. Optional "loose cartons" field.
- **Blind count mode** (supervisor option): the system hides expected quantities to avoid bias.
- **Validation**: unknown barcode → search product; container not in master → "new container" flagged for review; FG pallet no already counted elsewhere → conflict.

### 1.3 Supervisor live monitoring
- Progress per zone and per counter, entries/minute.
- Live grid map: pending / in-progress (with counter name) / done / recount.
- Live totals by **country → client → container → product**.
- Exceptions queue: duplicates, unknown products/containers, over-capacity, low OCR confidence, expired lots.
- Actions: **Request recount** of a location, void an entry (with reason), re-assign zones.

### 1.4 Review & finalize
1. Session → `REVIEW`: variance report (first count, so mostly a baseline).
2. Resolve exceptions, do recounts.
3. **Finalize**: post `COUNT_ADJ` movements; `stock_on_hand` becomes the official baseline.
4. Export Excel/PDF: stock by location, by container, by country.

## 2. Country-wise re-arrangement (after the baseline)
1. Admin assigns **zones to countries** (and optionally to big clients or containers) by **painting blocks/slots on the layout map** (`zone` + `location.zone_id`), sized by the pallet count per country from the baseline.
2. The **planner** builds a `rearrange_plan`:
   - For each pallet not in its target zone, pick the nearest free cell in the target zone.
   - **Mixed pallets** are flagged for **split** (create a new LPN per container) before moving.
   - Order moves to cut forklift travel, filling the free space first. A swap needs a temporary cell (staging zone).
3. Supervisor reviews the plan (before/after map) and releases **move tasks**.
4. Operator: scan pallet LPN → the system shows the **target slot highlighted on the map** with walking directions (block/row/col) → operator confirms the target slot (tap or type code) → done. Stock updates live.
5. The dashboard shows "% pallets in correct zone".

## 3. Daily operations (Phase 2+)
### 3.1 Receipt / putaway (from production or unload bay) with smart allocation
Select the **Unload Bay** (e.g., `UNLOAD-U1`, auto-remembered per device/shift) → scan new pallet (FG QR/LPN) → optionally hold briefly in the bay's linked receiving buffer (`RCV-1`), or let the **allocation engine** suggest the top 3 storage slots → operator picks one (or overrides with a reason) → confirms on the map → stored. The slot is reserved during the move so two people can't take it.

Rule-based scoring (weights editable in `allocation_rule`, no AI needed):
```
candidates = ACTIVE slots with free capacity, not reserved, not blocked, storage type NORMAL
score(slot) = 40 × [slot.zone.country == pallet.country]
            + 25 × [neighbour/same block holds same client]
            + 20 × [holds same container (Cont#)]
            + 10 × [holds same job]
            + proximity(slot, related pallets)
            + nearLoadBay(slot, container due soon)
            + nearUnloadBay(slot, arrival bay)
return top N by score (with reasons shown in the UI)
```
If there's no slot in the country zone, suggest overflow, then other warehouses.

### 3.2 Move / relocate
Scan pallet → pick the new slot on the map (or type the code). Moving a whole slot: "move all pallets from A-03-07 to OV-01-02".

### 3.3 Split / merge pallet
Scan source pallet → choose line and qty → scan or create target LPN.

### 3.4 Dispatch / loading (integration with the Loading System)
- Supervisor assigns container `RU16-19-26` to an active **Load Bay** (e.g., `LOAD-L1`, linked staging `STG-1`).
- The WMS shows a **pick list** with locations sorted by walk path toward that bay (and FEFO by best-before).
- When pallets move to the load bay's staging lane, or the Loader Dashboard confirms loading, the WMS posts `DISPATCH` movements and frees the locations.

### 3.5 Cycle counts
Weekly random or ABC cycle counts per zone, using the same counting flow with type `CYCLE`.

## 4. Search ("Where is my client's stock?")
Search box accepts a **container no, client, country, product code, barcode, pallet no or LPN**. Results: list plus highlighted cells on the map, with qty per location and lot/best-before.
