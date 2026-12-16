# 12 – Open Questions (confirm with Basilur)

## Labels & identification
1. Does the FG label (QA/DOC/025) ever list **more than one product/container** (mixed pallet)? Is there a sample?
2. Can the production team add a **QR/barcode to the FG label**? Who owns that system?
3. Is the FG **Pallet No** unique forever, or does it reset (yearly, per line)?
4. What does the **Cont#** format mean? E.g., `RU16-19-26` = country + ? + ? + year. Is the 2-letter prefix always the destination country?
5. Is **Job#** unique on its own or only within a container?
6. Mapping between the 5-digit **item code** (70481, 72881), the **product code** on the FG label (70290-01) and the **Loader product ID** (FGPR10BL-30115-00-MC-000-00)?
7. Is **Qty** on the FG label always in **cartons**?
8. Lot code meaning (`PL32425-3`, `RU150826.4`), and is best-before tracking required?

## Existing systems
9. What technology/database does the Production and Loading System use? Is there an **API** or can we get a **read-only DB user/view**?
10. Can we get exports of: products + barcodes, clients, containers/orders (with country, due date), jobs, FG pallets?
11. Should the WMS stock reduce automatically when the Loader Dashboard marks items loaded?

## Warehouse
12. Floor dimensions, aisles, racks (yes/no, how many levels)? A photo/drawing/CAD of the store (to trace in the Layout Designer)?
12a. Who designs and publishes the layout: Admin only, or Supervisors too?
12b. Are block letters/row/column numbers already painted on the floor, or will we add signage?
12c. How many **unload bays** (inbound from production/trucks) and **load bays** (outbound containers) does each store currently have, and can any bay serve both roles?
13. Standard pallet size (1200×1000 / 1200×800)? Max stack height? Floor stacking of 2 pallets?
14. Which overflow/temporary areas exist today (other buildings, corridors)?
15. Approximate counts: number of pallets, active containers, clients, countries, SKUs.
16. Can movements be **frozen** during the full count? Preferred date for the count?

## Users & infrastructure
17. How many counters/supervisors at the same time? Devices: phones or rugged scanners? Android versions?
18. Wi-Fi coverage in the warehouse?
19. Can a server/VM be provided on the LAN? Is a domain available for HTTPS? Is internet access allowed (for cloud OCR/backups)?
20. Languages required on the mobile UI (English / Sinhala / Tamil)?
21. Label printer available (Zebra)?

## Business rules
22. Country-wise arrangement: zone per **country**, per **client**, or per **container**? Which is the priority?
23. Who can approve stock adjustments?
24. Reports needed by management (format, frequency)?
