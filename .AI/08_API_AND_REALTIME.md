# 08 – API & Real-time Design

Base URL: `https://wms.<domain>/api/v1`. JSON. JWT bearer auth. All write calls accept an `Idempotency-Key` (client UUID).

## 1. REST endpoints (initial set)
### Auth
- `POST /auth/login` `{username, pin}` → `{accessToken, refreshToken, user}`
- `POST /auth/refresh`

### Scan resolution
- `POST /scan/resolve` `{code}` → `{type: LOCATION|PALLET|PRODUCT|FG_QR|UNKNOWN, data}` (one endpoint for every scan)
- `POST /ocr/fg-label` (multipart image) → `{text, fields:{palletNo, contNo, jobNo, productCode, qty}, confidence}`

### Layout
- `GET/POST/PATCH /zones`, `POST /zones/:id/generate-locations`
- `GET /locations?zone=A&status=ACTIVE`, `PATCH /locations/:id`
- `GET /locations/:code` (detail + current stock)
- `POST /labels/locations` `{locationIds, format: PDF|ZPL}`; `POST /labels/pallets` `{count}`

### Master data
- `GET /products?search=`, `GET /products/by-barcode/:barcode`
- `GET /containers?search=&country=`, `GET /clients`, `GET /countries`
- `POST /import/:entity` (CSV/XLSX), `POST /integration/sync`

### Counting
- `POST /count-sessions`, `GET /count-sessions/:id`, `POST /count-sessions/:id/{start|review|finalize|cancel}`
- `POST /count-sessions/:id/assignments`
- `POST /count-sessions/:id/locations/:locId/lock` / `unlock` / `done` / `empty` / `recount`
- `POST /count-sessions/:id/entries` (pallet + lines) → `201 {entry}`
- `PATCH /count-entries/:id`, `POST /count-entries/:id/void` `{reason}`
- `GET /count-sessions/:id/summary?groupBy=country|client|container|product|zone`
- `GET /count-sessions/:id/exceptions`
- `GET /count-sessions/:id/variance`

### Inventory & moves
- `GET /stock?country=&client=&container=&product=&location=` (search / "where is")
- `GET /pallets/:lpn`, `POST /pallets/:lpn/move` `{toLocation}`, `POST /pallets/:lpn/split`
- `POST /rearrange-plans` `{strategy}`, `GET /rearrange-plans/:id`, `POST /rearrange-plans/:id/release`
- `GET /move-tasks?assignedTo=me`, `POST /move-tasks/:id/complete`

### Reports
- `GET /reports/stock-by-location.xlsx`, `/reports/stock-by-container.xlsx`, `/reports/count-session/:id.xlsx`

## 2. WebSocket (Socket.IO) – namespace `/rt`
Clients join rooms after auth: `session:{id}`, `warehouse:{id}`, `user:{id}`.

| Event (server → client) | Payload | Used by |
|-------------------------|---------|---------|
| `count.entry.created` | entry + location + totals delta | Dashboard feed, map, KPIs |
| `count.entry.voided` | id, reason | Dashboard |
| `count.location.status` | locationId, status, user | Live map |
| `count.exception.raised` | exception | Exceptions panel |
| `count.session.progress` | done/total, pallets, cartons | KPI cards (throttled 1 s) |
| `stock.changed` | locationId, palletId, deltas | Map, stock explorer |
| `task.assigned` | moveTask | Operator phone |

- Server publishes through a **Redis adapter**, so it scales to multiple API instances.
- Dashboard clients apply **deltas**; on reconnect they re-fetch the summary (no stale state).

## 3. Offline sync (PWA)
1. Each entry gets a `client_uuid` and is saved to **IndexedDB** (outbox) first.
2. A service worker or background loop POSTs outbox items; the server de-duplicates on `client_uuid`.
3. Conflicts (location re-locked, session finalized) come back as `409` with a reason; the UI shows them in "Needs attention".
4. Master data (products, barcodes, containers) is cached locally so scans resolve offline.

## 4. Integration adapters (existing systems)
Priority order (confirm with Basilur IT):
1. **REST API** of the Loading/Production system, if one exists.
2. **Read-only DB view/user** on their database (e.g., `vw_products`, `vw_containers`, `vw_fg_pallets`).
3. **Scheduled CSV/Excel export** dropped into a shared folder, imported by the worker.
Data pulled: products + barcodes, containers/orders (client, country, due date), jobs, FG pallets (pallet no → cont/job/product/qty). The last one would make FG pallet lookup by number possible **without OCR**: type `68134` and get everything.
