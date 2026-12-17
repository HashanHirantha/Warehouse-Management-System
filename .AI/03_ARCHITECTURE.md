# 03 – System Architecture

## 1. Architectural style
- **Modular monolith** (one backend, clear modules). It's simple to deploy on-premises and can be split later if needed.
- **Mobile-first PWA** for the warehouse floor plus a **desktop web dashboard** for supervisors and admins, in one frontend codebase with role-based views.
- **On-premises LAN deployment**, next to the existing Loading System (192.168.100.x). It keeps working without internet.
- **Real-time** through WebSockets (Socket.IO) for the live count dashboard.
- **Offline-tolerant** scanning: entries queue in IndexedDB and sync when Wi-Fi returns.

## 2. High-level diagram
```mermaid
flowchart LR
  subgraph Floor["Warehouse Floor"]
    P1["Counter phone / rugged Android scanner (PWA)"]
    P2["Hardware scanner (keyboard wedge / Bluetooth)"]
    LBL["Label printer (Zebra) – pallet LPN QR"]
  end

  subgraph Office["Office"]
    D1["Supervisor dashboard (browser / TV)"]
    D2["Admin console + Layout Designer"]
  end

  subgraph Server["On-prem server (Docker)"]
    RP["Reverse proxy (Caddy) – HTTPS"]
    WEB["Web app (React PWA static)"]
    API["API (NestJS) – REST + Socket.IO"]
    OCR["OCR service (PaddleOCR, Python)"]
    JOB["Worker (BullMQ) – imports, reports, sync"]
    DB[("PostgreSQL")]
    RD[("Redis – pub/sub, queues, cache")]
    FS[("Object storage – photos, exports (MinIO / disk)")]
  end

  subgraph Existing["Existing Basilur systems"]
    PS["Production / FG label system"]
    LS["Loading System :3030"]
  end

  P1 -->|HTTPS + WSS| RP
  P2 --> P1
  D1 --> RP
  D2 --> RP
  RP --> WEB
  RP --> API
  API --> DB
  API --> RD
  API --> OCR
  API --> FS
  JOB --> DB
  JOB --> RD
  JOB <-->|"API / DB view / CSV"| PS
  JOB <-->|"API / DB view / CSV"| LS
  API --> LBL
```

## 3. Components
| Component | Responsibility |
|-----------|----------------|
| **Web PWA** | Scanner UI (camera barcode/QR), slot selection on the map, count entry, search, moves; supervisor dashboard, live map, reports; admin set-up and the **visual Layout Designer** (canvas) |
| **API (NestJS)** | Auth/RBAC, business rules, validation, transactions, layout versioning/publishing, allocation engine, WebSocket gateway, label generation (ZPL/PDF) |
| **OCR service** | `POST /ocr/fg-label` takes an image and returns text plus parsed fields with confidence |
| **Worker** | Master-data import/sync (products, containers, jobs), Excel exports, nightly snapshots, expiry alerts |
| **PostgreSQL** | System of record (stock, locations, counts, movements, audit) |
| **Redis** | Socket.IO adapter (multi-instance), job queues, short-lived cache, location locks |
| **Storage** | Optional label photos (evidence for disputed counts), generated reports |

## 4. Backend modules
```
auth        – login (username/PIN), JWT, roles
users       – users, devices
masterdata  – products, barcodes, clients, countries, containers, jobs, lots
layout      – warehouses, layout versions (draft/publish), layout elements (blocks, racks, customizable receiving/sending bays, staging, paths), slot generation, zones, locations, dock bays
allocation  – rule-based slot suggestion, slot reservations
pallets     – LPNs, pallet lines (mixed pallets)
counting    – count sessions, assignments, entries, recount, variance, finalize
inventory   – stock ledger (movements) + current stock view
moves       – putaway, relocate, consolidation tasks
planning    – country-wise re-arrangement planner
search      – "where is" queries
reports     – exports, dashboards (aggregations)
integration – production/loading system adapters
labels      – QR/ZPL/PDF generation for pallet LPN stickers and optional floor signage
realtime    – WebSocket gateway, event fan-out
audit       – append-only audit log
```

## 5. Key design principles
1. **Stock = ledger.** Every change (count adjustment, move, dispatch) is an **immutable movement row**. Current stock is a derived, materialized table that is updated in the same DB transaction. This gives a full audit trail.
2. **Scan-first, type-last.** Each screen expects a scan. Typing is the fallback.
3. **Server is authority, client is optimistic.** The PWA shows the entry right away and the server confirms. Each offline entry carries a client UUID (idempotency key), so retries never duplicate rows.
4. **Location lock.** Only one counter at a time works a location in a count session (soft lock in Redis with a timeout). This prevents double counting.
5. **Integrate, don't duplicate.** Product/barcode/container masters come from existing systems. The WMS owns only location and stock data.
6. **Config over code.** The store layout is **drawn by the admin** in the Layout Designer (not created by scanning). Zones, country allocation and allocation weights are edited in the admin UI.
7. **Geometry ≠ location.** Drawing data (x/y/size) is versioned separately from permanent location IDs, so redesigning the floor never breaks stock history.

## 6. Deployment
- One on-prem Linux VM or mini-server (4 vCPU, 8 GB RAM, SSD) running **Docker Compose**: `caddy`, `web`, `api`, `worker`, `ocr`, `postgres`, `redis`, `minio` (optional).
- **HTTPS is mandatory**: browsers allow camera access (`getUserMedia`) only on secure origins. Use an internal CA (Caddy `tls internal`) and install the root cert on devices, or use a real domain with DNS-01 certificates (e.g., `wms.basilurtea.lk` resolving to a LAN IP).
- Nightly `pg_dump` backups to a NAS plus off-site copy, with a tested restore.
- Optional later: a cloud replica or VPN access for management.

## 7. Non-functional requirements
| Area | Target |
|------|--------|
| Concurrency | 20+ simultaneous counters, 10 dashboards |
| Latency | Scan → saved < 500 ms on LAN; dashboard update < 2 s |
| Availability | Working hours; offline queue covers Wi-Fi gaps |
| Security | Role-based access, per-user login, audit log, HTTPS, no default passwords |
| Data retention | Movements/audit kept ≥ 5 years |
| Usability | Works on 5–6" Android phones with gloves: big touch targets (≥ 56 px), high contrast |
