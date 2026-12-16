# 13 – Coding Conventions & Repo Layout

## 1. Repo layout (planned)
```
/
├─ .AI/                     # planning docs (this folder)
├─ apps/
│  ├─ web/                  # React + Vite PWA (mobile + dashboard)
│  │  └─ src/{app,features/<module>,components,lib,scanner,offline,i18n}
│  ├─ api/                  # NestJS
│  │  └─ src/modules/<module>/{*.controller,*.service,*.gateway,dto}
│  │  └─ prisma/{schema.prisma,migrations,seed.ts}
│  └─ ocr/                  # Python FastAPI + PaddleOCR
├─ packages/
│  └─ shared/               # zod schemas, types, barcode parsers, constants
├─ infra/
│  ├─ docker-compose.yml
│  ├─ Caddyfile
│  └─ backup/
├─ docs/                    # user guides, label templates
└─ package.json, pnpm-workspace.yaml, turbo.json
```

## 2. Rules
- TypeScript `strict: true`. No `any` without a comment explaining why.
- **Shared Zod schemas** in `packages/shared` validate API input and frontend forms.
- Barcode/label parsing lives **only** in `packages/shared/barcode` and is unit-tested against the real sample values in `.AI/02`.
- Every stock change goes through `InventoryService.postMovement()` inside a DB transaction. No direct writes to `stock_on_hand`.
- Every write endpoint is idempotent (`client_uuid` / `Idempotency-Key`).
- Every state change emits a domain event, which the realtime gateway turns into a WebSocket event.
- No hard deletes. Use soft delete/void with a reason and an audit log entry.
- Naming: DB `snake_case`, TS `camelCase`, components `PascalCase`, location codes uppercase.
- Dates are stored in UTC and shown in Asia/Colombo time (`+05:30`).
- Conventional Commits (`feat(counting): ...`). PRs need passing lint and tests.
- Env config through `.env` (never commit secrets). Provide `.env.example`.

## 3. Test fixtures from real samples
| Input | Expected |
|-------|----------|
| `14792252956541` | ITF-14, valid check digit, product 72881 (Magic Fruits Earl Grey & Mandarin) |
| `24792252924851` | ITF-14, valid check digit, product 70940 |
| `20879855004112` | 14-digit loader barcode |
| FG label OCR text (sample 01) | palletNo 68134, contNo RU16-19-26, job 48, product 70290-01, qty 98, country RU |
| `LOC:FG1:A-03-07` | location A-03-07 (optional future QR signs) |
| Floor block `A`, rows 6, cols 10, levels 2, L→R, start 1 | 120 slots, first `A-01-01-1`, last `A-06-10-2` |
| Snake numbering, rows 2, cols 3 | physical positions left→right: row 1 = cols 01,02,03; row 2 = cols 03,02,01 |
| `B-BEFORE 10-10-2028 PL32425-3` | bestBefore 2028-10-10, lot PL32425-3 |
| `10.10.2026 10.10.2030 RU150826.4` | mfg 2026-10-10, bestBefore 2030-10-10, lot RU150826.4 |
