# 09 – Tech Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Language | **TypeScript** end-to-end | One language, shared types between frontend and backend |
| Frontend | **React 18 + Vite**, **PWA** (vite-plugin-pwa / Workbox) | Fast, installable on Android, offline support |
| UI | **Tailwind CSS + shadcn/ui** (Radix) | Quick, accessible, consistent |
| State / data | **TanStack Query** + **Zustand** | Server cache plus light local state |
| Forms/validation | **React Hook Form + Zod** (schemas shared with the API) | One source of validation rules |
| Barcode/QR scanning | **ZXing (`@zxing/browser`)** with native **BarcodeDetector API** when available | Handles ITF-14, EAN-13, Code128, QR in the browser |
| Hardware scanners | Keyboard-wedge listener (suffix Enter) | Zebra/Honeywell devices work out of the box |
| Offline storage | **Dexie (IndexedDB)** | Outbox and master-data cache |
| Map / Layout Designer | **react-konva (Konva)** canvas: drag/drop, transform, zoom/pan, thousands of slots at 60 fps; the same renderer powers the read-only live maps | Interactive store designer and live warehouse map |
| Charts | **Recharts** | Dashboard KPIs |
| Backend | **NestJS** (Node 20 LTS) | Modular, DI, guards for RBAC, WebSocket gateway built in |
| ORM | **Prisma** | Type-safe, migrations |
| Database | **PostgreSQL 16** | Reliable, transactions, JSONB, materialized views |
| Real-time | **Socket.IO** + Redis adapter | Reconnects, rooms, fallbacks |
| Queue / jobs | **BullMQ** (Redis) | Imports, exports, sync, scheduled jobs |
| OCR | **PaddleOCR** (Python FastAPI micro-service); fallback **Tesseract.js** | Offline OCR for the text-only FG labels |
| Excel | **ExcelJS** | Imports and exports |
| Labels | **ZPL** templates (Zebra) + **PDFKit** for PDF; `qrcode` lib | Pallet LPN stickers, optional floor signage |
| Auth | JWT (access + refresh), argon2 for PIN/password hashes | Simple, LAN-friendly |
| Proxy / TLS | **Caddy** | Automatic internal HTTPS (needed for camera access) |
| Deployment | **Docker Compose** on an on-prem Linux server | Easy install and update |
| Monorepo | **pnpm workspaces + Turborepo** | `apps/web`, `apps/api`, `apps/ocr`, `packages/shared` |
| Testing | **Vitest** (unit), **Jest/Supertest** (API), **Playwright** (E2E on mobile viewport) | Confidence |
| Lint/format | ESLint + Prettier, Husky + lint-staged | Consistency |
| Logging/monitoring | Pino logs, Uptime Kuma, optional Grafana | Operations |

## Hardware recommendations
| Item | Recommendation |
|------|----------------|
| Counting devices | Budget: Android phones (Android 10+, good autofocus camera) with Chrome. Better: **rugged Android scanners** (Zebra TC21/TC26, Honeywell CT30/EDA52) with built-in laser scanners, which read ITF-14 much faster than a camera |
| Label printer | Zebra ZD421/ZT230 for pallet LPN stickers (location signs can be printed on an office printer from the signage sheet) |
| Location signs | Painted block letters and row/column numbers, or A4 laminated signs generated from the layout |
| Wi-Fi | Survey warehouse coverage; add access points if there are dead zones (offline mode covers short gaps) |
| Server | Small on-prem server/VM: 4 vCPU, 8–16 GB RAM, 256 GB SSD, UPS |
| Dashboard TV | Any smart TV or mini-PC with a browser in kiosk mode |

## Alternatives considered
- **Next.js full-stack**: fine, but a separate NestJS API keeps WebSockets, queues and integrations cleaner.
- **Firebase/Supabase (cloud)**: quick realtime, but needs internet in the warehouse and puts data off-site. Use only if Basilur prefers cloud.
- **Native Android (Kotlin/Flutter)**: better scanner SDK integration (Zebra DataWedge). Not needed if a PWA plus keyboard-wedge works, and it can be added later because the API is shared.
