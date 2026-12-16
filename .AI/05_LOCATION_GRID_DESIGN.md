# 05 – Location Grid Design

## 1. Concept
The floor is split into **zones**. Each zone is a **grid of pallet-sized cells** (rows × columns, plus optional levels for racks). Every cell is a **location** with a unique code and a printed **QR label**.

```
Zone A (floor, 6 rows × 10 cols)          Zone OV (overflow / temporary)
     C01 C02 C03 C04 C05 C06 ...            OV-01-01  OV-01-02 ...
R01  [ ] [ ] [ ] [ ] [ ] [ ]
R02  [ ] [ ] [ ] [ ] [ ] [ ]
R03  [ ] [ ] [■] [ ] [ ] [ ]   ■ = A-03-03
...
```

## 2. Location code convention
`<ZONE>-<ROW 2d>-<COL 2d>[-<LEVEL>]`
- `A-03-07`: zone A, row 3, column 7 (floor)
- `R1-02-05-3`: rack zone R1, bay row 2, column 5, level 3
- `OV-01-04`: overflow area
- `STG-01`: staging/dispatch lane (single-cell zones are allowed)

QR payload: `LOC:FG1:A-03-07` (warehouse + code). The human-readable code is printed large under the QR so people can read it from 3 m.

## 3. Flexibility (client requirement: "area can change")
| Need | How |
|------|-----|
| Re-size a zone (more rows/cols) | Admin grid editor adds cells; existing codes don't change |
| Remove cells (pillar, walkway) | Mark cell `BLOCKED` (shown grey, can't be used) |
| Products stored elsewhere (another building/temporary area) | Create a new zone, type `OVERFLOW`, with its own small grid or free-named locations |
| Bigger slot (2 pallets) | `capacity_pallets = 2`, or merge cells |
| Re-organize totally | New `layout_version`; old locations `RETIRED` once empty; history keeps old codes |
| Floor stacking (pallet on pallet) | Use `level` 1/2 on floor cells, or capacity 2 |

## 4. Map rendering
- Every location stores `x, y, w, h` (grid units), so the dashboard draws a **2D floor map** (SVG/Canvas).
- Cell color modes: **fill status** (empty/partial/full), **country** (color per country), **client/container**, **count progress** (pending/in-progress/done/recount), **mixed pallet** (hatched), **expiry risk**.
- Click a cell to see its pallets, lines, last count and history.

## 5. Labels
- Location label: 100 × 150 mm (or A5) laminated/vinyl, QR ≥ 50 mm, code font ≥ 40 pt. Fix it to the floor (floor-marking label) or to an overhead/column sign so it can be scanned from standing height.
- Pallet LPN label: 100 × 50 mm thermal sticker, QR plus `P-000123`.
- Generate them as **ZPL** for Zebra printers or as **PDF sheets** for office printers.

## 6. Setup procedure (one time)
1. Measure the store and draw zones on paper or a CAD drawing. Decide aisles (forklift/hand-pallet width).
2. Mark the floor grid with paint or tape, one cell = one pallet (Euro 1200×800 / standard 1200×1000, confirm).
3. Enter zones in the admin UI; the system auto-generates cells and codes.
4. Print and fix location labels.
5. Walk-test: scan each label and confirm the code matches the physical place.
