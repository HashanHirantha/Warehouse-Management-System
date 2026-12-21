# Basilur Tea — Warehouse Management System (WMS)

Full-stack **Node.js + TypeScript** monorepo built for Basilur Tea Export (Pvt) Ltd, grounded in Software Engineering best practices, global CSS design tokens, and HCI principles.

## Monorepo Architecture

```
/
├─ packages/shared/       # Shared Zod schemas, GS1 ITF-14 & QA/DOC/025 parsers, layout slot generator, smart allocation & rearrangement algorithms
├─ apps/api/              # Node.js Express + TypeScript + Prisma ORM + Socket.IO real-time backend (+ slim multi-stage Dockerfile)
├─ apps/web/              # React 18 + Vite + TypeScript frontend with pure Global CSS Design System (+ tiny Nginx Alpine Dockerfile)
├─ docker-compose.yml     # One-command Docker startup (api + web + persistent volume)
├─ infra/                 # On-prem Factory LAN HTTPS overlay (Caddy internal TLS for mobile phone camera scanning)
└─ .AI/                   # Complete architecture docs, sample carton/label photos & HCI UI mockups
```

## Key Features
- **Visual Warehouse Layout Designer** — Draw stores manually (no location QR scanning), auto-generate pallet slots (`LTR`/`RTL`/`SNAKE`), mark pillars/blocked cells, add/remove **unified Receiving & Sending Bays** (`BAY-1`, `BAY-2`, `BAY-3`…) on any wall, validate, and publish versions without breaking stock history.
- **Supervisor Live Stock Count Dashboard** — Real-time Socket.IO updates across concurrent floor counters, KPI progress, live floor map with counter badges, country totals, exception alerts (duplicate FG labels, expired 2023 lots), and Excel export.
- **Find Stock & Smart Allocation** — Search by container (`RU16-19-26`), client, product, ITF-14 barcode, or pallet; inspect slot details; relocate with rule-based smart suggestions; split mixed-client pallets.
- **Country-Wise Re-Arrangement Planner** — Side-by-side **Before (Mixed) → After (Country-Wise)** floor map comparison, mixed-pallet split-first tasks, and executable forklift move queue.
- **Mobile Floor Counter PWA Mode** — Glove-friendly 4-tile home, visual map slot picker + Row/Col quick picker + `Next Slot`, `@zxing/browser` camera & laser-wedge barcode scanner, Finish Good label OCR parser, giant `− / +` quantity stepper, mixed-pallet support, and offline sync outbox.

---

## Run with Docker (Recommended — Zero Local `node_modules`)

From the project root (`e:\Warehouse Management System`):

```bash
docker compose up --build
```

What happens automatically on startup:
1. Builds slim multi-stage Node.js API (`apps/api/Dockerfile`) and tiny ~50 MB Nginx React frontend (`apps/web/Dockerfile`).
2. Syncs the Prisma database schema into the persistent Docker volume (`basilur_wms_data:/data/basilur-wms.db`).
3. Runs the idempotent seed script on first boot (2 warehouses, 3 unified bays, real Basilur SKUs/ITF-14 barcodes, containers, 25 pallets, and active stock count).
4. Starts both containers with healthchecks and WebSocket reverse proxying.

- **Web App:** `http://localhost:5173`
- **API Health:** `http://localhost:4000/api/v1/health`
- **Demo Accounts (PIN `1234`):** `admin` (S. Perera), `supervisor` (N. Silva), `kamal` (Counter), `viewer` (Loading Team)

### Stop / Reset Containers
```bash
docker compose down        # stop containers (keeps database data)
docker compose down -v     # stop containers AND reset database volume
```

### Factory LAN HTTPS (for Mobile Camera Scanning)
```bash
docker compose -f docker-compose.yml -f infra/docker-compose.yml up --build -d
```

---

## Important Windows Tip (Keep Drive `C:` Free!)

On Windows, Docker Desktop defaults to storing images and volumes inside WSL2 on `C:\Users\<user>\AppData\Local\Docker\wsl`. Before running `docker compose up --build`:
1. Open **Docker Desktop → Settings → Resources → Advanced → Disk image location**.
2. Change it to a folder on your larger drive (for example, `E:\DockerData`) and click **Apply & Restart**.
3. Optionally clear leftover package/build caches if needed:
   ```powershell
   pnpm store prune
   npm cache clean --force
   docker builder prune -f
   ```
