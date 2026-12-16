# 04 – Data Model

## 1. ERD
```mermaid
erDiagram
  WAREHOUSE ||--o{ LAYOUT_VERSION : "designed as"
  LAYOUT_VERSION ||--o{ LAYOUT_ELEMENT : contains
  LAYOUT_ELEMENT ||--o{ LOCATION : "generates slots"
  LAYOUT_ELEMENT ||--o| DOCK_BAY : "defines bay"
  WAREHOUSE ||--o{ DOCK_BAY : has
  DOCK_BAY }o--o| CONTAINER_ORDER : "currently docked"
  WAREHOUSE ||--o{ ZONE : has
  ZONE ||--o{ LOCATION : tags
  LOCATION ||--o{ SLOT_RESERVATION : reserved
  PALLET ||--o{ PALLET_STATUS_HISTORY : has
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

### Layout (designed manually in the Layout Designer, see [05](05_LOCATION_GRID_DESIGN.md))
| Table | Columns |
|-------|---------|
| `warehouse` | id, code (`FG1`), name, address, width_m, length_m, default_pallet_w_m, default_pallet_l_m, background_image_id, background_scale, is_active |
| `layout_version` | id, warehouse_id, version_no, status (`DRAFT`/`PUBLISHED`/`ARCHIVED`), notes, created_by, published_by, published_at. **Only one `PUBLISHED` per warehouse** |
| `layout_element` | id, layout_version_id, stable_key (survives versions), type (`FLOOR_BLOCK`/`RACK`/`RECEIVING`/`STAGING`/`OVERFLOW`/`QUARANTINE`/`DOCK_BAY`/`WALL`/`PILLAR`/`DOOR`/`PATH`/`WALKWAY`/`OFFICE`/`RESTRICTED`/`LABEL`), name/prefix (`A`, `UNLOAD-U1`), x, y, width, height, rotation (m), is_storage, config (jsonb: for storage = rows, cols, levels, slot_w, slot_l, gap, numbering; for `DOCK_BAY` = wall_edge, role, access_type, linked_buffer_key), style (jsonb: color) |
| `dock_bay` | id (**permanent**), warehouse_id, element_stable_key, code (`UNLOAD-U1`, `LOAD-L1`), name, role (`UNLOAD`/`LOAD`/`BOTH`), access_type (`PRODUCTION_TRANSFER`/`TRUCK`/`CONTAINER_20FT`/`CONTAINER_40FT`/`RAMP`), wall_edge (`N`/`S`/`E`/`W`/`INTERIOR`), width_m, linked_buffer_element_key (nullable, e.g. `RCV-1`/`STG-1`), status (`ACTIVE`/`BUSY`/`MAINTENANCE`/`BLOCKED`/`RETIRED`), current_container_order_id (nullable), first_version, last_version |
| `zone` | id, warehouse_id, code, name, color, purpose (`COUNTRY`/`CLIENT`/`CONTAINER`/`GENERAL`/`QUARANTINE`), is_active. Zones are **logical tags**, not geometry |
| `location` | id (**permanent**), warehouse_id, element_stable_key, zone_id (nullable), code (`A-02-04`, `A-02-04-2`, `RCV-1-01`), row, col, level, type (`NORMAL`/`RECEIVING`/`STAGING`/`OVERFLOW`/`QUARANTINE`/`DISPATCH`), capacity_pallets (default 1), max_stack, status (`ACTIVE`/`BLOCKED`/`RETIRED`), first_version, last_version |
| `location_code_history` | location_id, old_code, new_code, changed_at, changed_by |
| `slot_reservation` | id, location_id, pallet_id / move_task_id, reserved_by, expires_at, status. Unique active reservation per slot |

Geometry for drawing a slot = parent element geometry + row/col/level index, computed by the frontend and cached by the API. Moving a block on the canvas never changes `location.id`.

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
| `pallet` | id, lpn (`P-000123`, unique), fg_pallet_no (`68134`, from FG label), location_id (nullable while in transit), status (see lifecycle below), is_mixed (derived), created_from (`COUNT`/`RECEIPT`/`IMPORT`), fg_label_photo_id |
| `pallet_status_history` | pallet_id, from_status, to_status, ts, user_id, ref |
| `pallet_line` | id, pallet_id, product_id, container_order_id, job_id, lot_id, qty_cartons, uom (`CARTON`) |
| `stock_movement` | id (bigserial), ts, type (`COUNT_ADJ`/`RECEIPT`/`MOVE`/`SPLIT`/`MERGE`/`DISPATCH`/`WRITE_OFF`), pallet_line_id, product_id, container_order_id, from_location_id, to_location_id, qty_delta, ref_type, ref_id, user_id, device_id, reason |
| `stock_on_hand` (materialized) | location_id, pallet_id, product_id, container_order_id, lot_id, qty, updated_at |

### Counting
| Table | Columns |
|-------|---------|
| `count_session` | id, name ("Full count Dec-2026"), type (`FULL`/`CYCLE`/`ZONE`/`RECOUNT`), warehouse_id, blind (bool), status (`DRAFT`/`ACTIVE`/`REVIEW`/`FINALIZED`/`CANCELLED`), started_at, finalized_at, created_by |
| `count_assignment` | id, session_id, user_id, element_stable_key (block) / zone_id / location range |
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

### Allocation settings
| Table | Columns |
|-------|---------|
| `allocation_rule` | id, warehouse_id, rule (`SAME_COUNTRY_ZONE`/`SAME_CLIENT`/`SAME_CONTAINER`/`SAME_JOB`/`NEAR_RELATED`/`NEAR_LOAD_BAY`/`NEAR_UNLOAD_BAY`/`FEFO`), weight (int), enabled. Admin-editable scoring weights |

## 3. Pallet status lifecycle
```mermaid
stateDiagram-v2
  [*] --> EXPECTED: production feed
  [*] --> STORED: found in stock count
  EXPECTED --> RECEIVED: arrives at store
  RECEIVED --> STORED: put to slot
  STORED --> STORED: move
  STORED --> RESERVED: assigned to container load
  RESERVED --> STAGED: moved to staging lane
  STAGED --> LOADED: loaded (Loader Dashboard / WMS scan)
  LOADED --> DISPATCHED: container departed
  STORED --> EMPTY: all lines moved out / split
  STORED --> QUARANTINE: damaged / expired
  QUARANTINE --> STORED: released
```
Transitions only happen through an operation with validation. For example, a pallet can't become `DISPATCHED` unless it is `LOADED`, and it can't be loaded into two active containers.

## 4. Key business rules
1. `pallet.lpn` and `pallet.fg_pallet_no` are **unique among active pallets**. Scanning an FG pallet number already recorded at another location in the same session raises a **"possible duplicate / pallet moved" conflict** for the supervisor.
2. A pallet can have **many lines** (mixed client/product). `is_mixed = count(distinct container_order_id) > 1`.
3. **Country** comes from `container_order.country_iso2` (parsed from the `Cont#` prefix and editable).
4. A location holds up to `capacity_pallets` active pallets. Going over capacity gives a warning, not a block (reality wins).
5. Finalizing a count session: for every counted location, compare counted vs. system stock and post `COUNT_ADJ` movements. Locations that weren't counted keep their stock unless the session is `FULL` and the supervisor chooses "zero uncounted".
6. Nothing is hard-deleted. Use `voided_at` / `RETIRED` status and record it in the audit log.
7. Changing the layout means editing a **draft** `layout_version` and then **publishing** it. Publishing is blocked if it would retire or remove a slot that still holds stock, or retire a `dock_bay` that currently has an active container/transfer docked. Bays, doors, paths, walls and other non-storage elements never generate locations.
8. A slot can't be allocated to two pallets at once beyond its capacity. Use a DB transaction plus a unique active `slot_reservation`.
9. Every move records the user, from-slot, to-slot and time (in `stock_movement`).
10. Unload/load bays are fully customizable per warehouse (role `UNLOAD`/`LOAD`/`BOTH`, wall position, size, access type, linked receiving/staging buffer, and live operational status) and keep permanent IDs across layout versions.
