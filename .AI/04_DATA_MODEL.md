# 04 – Data Model

## 1. ERD
```mermaid
erDiagram
  WAREHOUSE ||--o{ ZONE : has
  ZONE ||--o{ LOCATION : has
  COUNTRY ||--o{ CLIENT : has
  CLIENT ||--o{ CONTAINER_ORDER : places
  CONTAINER_ORDER ||--o{ JOB : includes
  PRODUCT ||--o{ PRODUCT_BARCODE : has
  PRODUCT ||--o{ LOT : has
  LOCATION ||--o{ PALLET : holds
  PALLET ||--o{ PALLET_LINE : contains
  PRODUCT ||--o{ PALLET_LINE : is
  CONTAINER_ORDER ||--o{ PALLET_LINE : "belongs to"
  JOB ||--o{ PALLET_LINE : "from"
  LOT ||--o{ PALLET_LINE : "lot"
  COUNT_SESSION ||--o{ COUNT_ASSIGNMENT : has
  COUNT_SESSION ||--o{ COUNT_ENTRY : has
  LOCATION ||--o{ COUNT_ENTRY : at
  PALLET ||--o{ COUNT_ENTRY : of
  USER ||--o{ COUNT_ENTRY : by
  PALLET_LINE ||--o{ STOCK_MOVEMENT : changes
  LOCATION ||--o{ STOCK_MOVEMENT : "from/to"
  ZONE ||--o{ ZONE_ALLOCATION : "assigned to"
  COUNTRY ||--o{ ZONE_ALLOCATION : gets
  MOVE_TASK }o--|| PALLET : moves
```

## 2. Tables (core columns)

### Layout
| Table | Columns |
|-------|---------|
| `warehouse` | id, code (`FG1`), name, address, is_active |
| `zone` | id, warehouse_id, code (`A`), name, type (`RACK`/`FLOOR`/`OVERFLOW`/`STAGING`/`QUARANTINE`/`DISPATCH`), color, rows, cols, levels, origin_x, origin_y, is_active |
| `location` | id, zone_id, code (`A-03-07` or `A-03-07-2`), row, col, level, capacity_pallets (default 1), max_height, status (`ACTIVE`/`BLOCKED`/`RETIRED`), x, y, w, h (map drawing), layout_version, qr_payload |

### Master data (synced from production/loading systems)
| Table | Columns |
|-------|---------|
| `country` | iso2 (`RU`), name, color |
| `client` | id, code, name, country_iso2, external_ref |
| `container_order` | id, cont_no (`RU16-19-26`), client_id, country_iso2 (from prefix), due_date, status (`OPEN`/`LOADING`/`SHIPPED`), external_ref |
| `job` | id, job_no (`48`), container_order_id, product_id, planned_qty |
| `product` | id, item_code (`70290-01`/`72881`), loader_code (`FGPR10BL-30115-00-MC-000-00`), description, range (`Magic Fruits`), pack_config (`1.5g x 25 x 12`), net_wt, gross_wt, cartons_per_pallet, is_active |
| `product_barcode` | id, product_id, barcode (`14792252956541`), type (`ITF14`/`EAN13`/`QR`), level (`CARTON`/`UNIT`) |
| `lot` | id, product_id, lot_code (`PL32425-3`/`RU150826.4`), mfg_date, best_before |

### Pallets & stock
| Table | Columns |
|-------|---------|
| `pallet` | id, lpn (`P-000123`, unique), fg_pallet_no (`68134`, from FG label), location_id (nullable while in transit), status (`STORED`/`IN_TRANSIT`/`STAGED`/`SHIPPED`/`EMPTY`), is_mixed (derived), created_from (`COUNT`/`RECEIPT`), fg_label_photo_id |
| `pallet_line` | id, pallet_id, product_id, container_order_id, job_id, lot_id, qty_cartons, uom (`CARTON`) |
| `stock_movement` | id (bigserial), ts, type (`COUNT_ADJ`/`RECEIPT`/`MOVE`/`SPLIT`/`MERGE`/`DISPATCH`/`WRITE_OFF`), pallet_line_id, product_id, container_order_id, from_location_id, to_location_id, qty_delta, ref_type, ref_id, user_id, device_id, reason |
| `stock_on_hand` (materialized) | location_id, pallet_id, product_id, container_order_id, lot_id, qty, updated_at |

### Counting
| Table | Columns |
|-------|---------|
| `count_session` | id, name ("Full count Dec-2026"), type (`FULL`/`CYCLE`/`ZONE`/`RECOUNT`), warehouse_id, blind (bool), status (`DRAFT`/`ACTIVE`/`REVIEW`/`FINALIZED`/`CANCELLED`), started_at, finalized_at, created_by |
| `count_assignment` | id, session_id, user_id, zone_id or location range |
| `count_location_status` | session_id, location_id, status (`PENDING`/`IN_PROGRESS`/`DONE`/`EMPTY`/`RECOUNT`), locked_by, locked_at, done_by, done_at |
| `count_entry` | id, client_uuid (idempotency, unique), session_id, location_id, pallet_id, product_id, container_order_id, job_id, lot_id, qty, source (`SCAN`/`OCR`/`MANUAL`), raw_scans (jsonb), ocr_confidence, photo_id, user_id, device_id, created_at, voided_at, void_reason |

### Planning & tasks
| Table | Columns |
|-------|---------|
| `zone_allocation` | id, zone_id, country_iso2 / client_id / container_order_id, priority, valid_from |
| `move_task` | id, plan_id, pallet_id, from_location_id, to_location_id, status (`OPEN`/`IN_PROGRESS`/`DONE`/`SKIPPED`), assigned_to, sequence |
| `rearrange_plan` | id, name, strategy, status, created_by, stats (jsonb) |

### Security & audit
| Table | Columns |
|-------|---------|
| `app_user` | id, username, full_name, pin_hash / password_hash, role (`ADMIN`/`SUPERVISOR`/`COUNTER`/`VIEWER`), is_active |
| `device` | id, name, last_seen |
| `audit_log` | id, ts, user_id, action, entity, entity_id, before (jsonb), after (jsonb), ip |

## 3. Key business rules
1. `pallet.lpn` and `pallet.fg_pallet_no` are **unique among active pallets**. Scanning an FG pallet number already recorded at another location in the same session raises a **"possible duplicate / pallet moved" conflict** for the supervisor.
2. A pallet can have **many lines** (mixed client/product). `is_mixed = count(distinct container_order_id) > 1`.
3. **Country** comes from `container_order.country_iso2` (parsed from the `Cont#` prefix and editable).
4. A location holds up to `capacity_pallets` active pallets. Going over capacity gives a warning, not a block (reality wins).
5. Finalizing a count session: for every counted location, compare counted vs. system stock and post `COUNT_ADJ` movements. Locations that weren't counted keep their stock unless the session is `FULL` and the supervisor chooses "zero uncounted".
6. Nothing is hard-deleted. Use `voided_at` / `RETIRED` status and record it in the audit log.
7. Changing the grid creates a new `layout_version`. Retiring a location that still holds stock is blocked until the stock is moved.
