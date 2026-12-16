# 02 – Label & Barcode Analysis (from sample photos)

Photos are stored in [`samples/`](samples). This analysis drives how we **identify** a product, a client and a pallet.

## 1. What exists today

### 1.1 Finish Good Product Identification Label (per pallet) – `samples/01_*, 03_*`
```
Finish Good Product Identification Label      QA/DOC/025
Date : 2026-12-02
Time : 18:52
Pallet No : 68134
Cont#        Job#   Product     Qty
RU16-19-26   48     70290-01    98
```
- **The most important label.** It links **pallet → container (client/country) → job → product → qty**.
- `Cont#` starts with an **ISO country code** (`RU`, `US`, …), which is how we get the **country**.
- ⚠️ **No barcode or QR is visible.** It's plain thermal text, so we need **OCR** or **manual entry** (see §3).
- The label may hold **more than one line** for mixed pallets (to confirm).

### 1.2 Carton item code (printed box) – `samples/01_, 04_, 05_, 08_`
- Large boxed 5-digit number: `70481`, `71703`, `72881`, `70940`. This is the **item/carton design code**.
- Some cartons are client-specific (e.g., Russian-language carton `70940` with an EAC mark).

### 1.3 Carton barcode – ITF-14 / GTIN-14 – `samples/05_, 08_`
- `14792252956541` (Magic Fruits Earl Grey & Mandarin, 1.5g × 25 × 12, item `72881`, "4516-00 MC, 2 OF 2")
- `24792252924851` (Tin caddy, foil-enveloped, 2g × 20 × 12, item `70940`)
- Prefix `479` is the GS1 Sri Lanka prefix. The first digit (1/2) is the packaging indicator.
- Identifies the **product (SKU)**, **not the client or the pallet**.

### 1.4 Batch / best-before labels and inkjet codes – `samples/04_, 07_, 09_, 10_`
| Example | Meaning (assumed) |
|---------|-------------------|
| `10.10.2026 / 10.10.2030 / RU150826.4` | Mfg date / best-before / lot (RU = Russia) |
| `B-BEFORE 10-10-2028 / PL32425-3` | Best-before / production lot |
| `B.BEFORE 16.11.2029 / PL32…106` with "EXP" marker | Lot plus export marking |
| `B-BEFORE 28-06-2023 / PL31326-9` | **Expired** stock is still in the store, which we must flag |
- Different date formats (`dd.mm.yyyy`, `dd-mm-yyyy`). Text only, no barcode.

### 1.5 QA sticker – `samples/02_`
- Yellow "Honest logo scanned & verified – 71703 – 69 – -1010": QA verification (item 71703, carton/serial 69, ref -1010). Informational only.

### 1.6 Existing Loader Dashboard – `samples/06_`
- Web app on the LAN: `192.168.100.77:3030/loader`.
- Product IDs like `FGPR10BL-30115-00-MC-000-00` and barcodes like `20879855004112` (14-digit).
- Per container (`US10-10-26`): Scheduled / Loaded / Remaining, weight verification, Start/Hold/Complete.
- ➜ There is a **product master with barcode ↔ product ID mapping** and **container schedules**. **Integrate with these instead of duplicating them.**

## 2. Identification model (what each scan gives us)
| Need | Source | Capture method |
|------|--------|----------------|
| Location | **Admin-designed layout** (no location scanning) | Tap the slot on the map / Block→Row→Col picker / Next slot |
| Product (SKU) | ITF-14 carton barcode → product master | Camera/scanner – 1 scan |
| Client / country / container / job | FG label `Cont#`, `Job#` | OCR, new QR, or pick from list |
| Pallet identity | FG label `Pallet No` | OCR, new QR, or our LPN sticker |
| Qty (cartons) | FG label `Qty` (pre-filled), user confirms/edits | Stepper (+/-) keypad |
| Lot / best-before | Batch label | Optional OCR or manual; needed for FEFO |

## 3. Strategy for the text-only FG label (key decision)
**Option A – Ask production to add a QR to QA/DOC/025** *(best long-term, recommended)*
QR payload example (JSON or pipe-delimited):
```
BWMS1|PAL=68134|CONT=RU16-19-26|JOB=48|PRD=70290-01|QTY=98|DT=2026-12-02T18:52
```
One scan captures everything. It needs a small change in the production label template.

**Option B – OCR on the phone camera** *(for existing stock during the first count)*
- OCR engine: **server-side PaddleOCR** on the LAN server (best accuracy on thermal print, works offline from the internet). Fallback: **Tesseract.js** in the browser. Use cloud OCR (Google Cloud Vision) only if internet access is allowed. Parse the text with regex:
  - `Pallet No\s*:\s*(\d+)`
  - `([A-Z]{2}\d{2}-\d{2}-\d{2})\s+(\d+)\s+(\d{5}(?:-\d{2})?)\s+(\d+)`
- The parsed fields are always shown to the user for **confirmation**, never auto-saved.
- Validate against the container/job master (if `RU16-19-26` exists, accept; otherwise warn).

**Option C – Our own pallet LPN sticker** *(recommended for the first count)*
- On first touch, the counter sticks a pre-printed **WMS pallet QR (LPN)** such as `P-000123` on the pallet and links it to the FG data (by OCR or manual entry).
- After that, **every future action on that pallet is one scan**.

➡️ **Recommendation:** use **C + B** for the initial stock count, and push for **A** for all new production.

## 4. Barcode parsing rules (scanner service)
| Pattern | Type | Action |
|---------|------|--------|
| `^LOC:` | Location QR (**optional, future only**; locations are selected on the map) | Set current slot |
| `^P-\d{6}$` / `^BWMS1\|` | WMS pallet LPN / FG QR | Load or create pallet |
| `^\d{14}$` (valid GS1 check digit) | ITF-14 / GTIN-14 | Look up product |
| `^\d{13}$` | EAN-13 (unit) | Look up product (unit level) |
| `^FG[A-Z0-9-]+$` | Loader product ID | Look up product |
| other | Unknown | Show "unknown code" with manual search |
Always validate the GS1 mod-10 check digit for 13/14-digit codes.
