# 11 – Suggestions, Risks & Mitigations

## 1. Top suggestions
1. **Put a pallet identity (LPN QR) on every pallet during the first count.** The FG label has no barcode. With our LPN sticker, the first touch is slow (OCR/manual) and every later touch is one scan.
2. **Ask production to add a QR code to the FG label (QA/DOC/025).** It's the biggest single speed-up: one scan gives pallet no, container, job, product and qty. Payload format is in [02](02_LABEL_AND_BARCODE_ANALYSIS.md#3-strategy-for-the-text-only-fg-label-key-decision).
3. **Pull the FG pallet list from the production system.** If we can look up `Pallet No 68134` → cont/job/product/qty, counters only type or scan the pallet number, and OCR becomes a backup.
4. **Draw the layout accurately and mark the floor to match.** Locations are designed in the app, not scanned, so the floor must have clear **block letters and row/column numbers** that match the map. Otherwise counters pick the wrong slot. Walk-test after every publish.
5. **Count by zone, one counter per location** (system lock). Run a **pilot** on one zone before the full count.
6. **Freeze movements during the full count**, or record any movement in the system during the count. Otherwise counts drift.
7. **Break up mixed pallets during re-arrangement.** Mixed pallets make country-wise storage and loading harder, so the planner flags them for splitting.
8. **Use a staging/dispatch zone** per outgoing container. Pallets for the next loading go there first, which links the WMS cleanly to the Loader Dashboard.
9. **Use rugged scanners for heavy use.** Phone cameras are OK for the pilot; laser scanners read ITF-14 far faster in low light and on shrink-wrapped cartons.
10. **Track best-before dates.** The samples show cartons with `B-BEFORE 28-06-2023`, which is expired stock in the store. A FEFO/expiry report has immediate value.
11. **Keep the WMS separate from, but integrated with, the Loading System.** Don't modify their system. Read data through API/DB view/CSV and share container codes as the common key.
12. **Supervisor approval for adjustments.** Counters enter data; only supervisors finalize or void, and everything is audited.

## 2. Risks
| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| FG label text-only, OCR errors | Wrong client/qty | High | Always confirm OCR fields; validate against masters; LPN after first touch; push for QR |
| Camera can't scan on HTTP | No scanning | High | HTTPS via Caddy internal CA / proper domain (set up in Phase 0) |
| Poor Wi-Fi in warehouse | Lost/slow entries | Medium | Offline outbox, Wi-Fi survey, extra APs |
| No access to production/loading data | Manual master data | Medium | CSV/Excel import fallback from day 1 |
| Double counting / missed pallets | Wrong baseline | Medium | Location lock, FG pallet-no uniqueness check, LPN, "location done" status, recount |
| Stock moves during count | Variance | Medium | Movement freeze or in-app moves only |
| Counter selects the wrong slot (no location scan) | Pallet recorded in the wrong place | Medium | Floor/wall signage matching the map, highlighted slot plus code shown big, "Next slot" sequencing, supervisor spot checks; optional QR row signs later |
| Layout changed while counting | Confusing slots | Low | Publishing is blocked while a count session is ACTIVE (or needs an admin override) |
| Grid changes break history | Confusion | Low | Draft/publish versions, permanent location IDs, retire instead of delete |
| User adoption (complex UI) | Data quality drops | Medium | Scan-first UI, ≤ 3 taps, training, local language labels, pilot feedback |
| Labels damaged/unreadable | Slow counting | Medium | Durable label material; manual code fallback; reprint button |
| Server failure | Downtime | Low | Docker restart policies, UPS, nightly backups with tested restore |

## 3. Things deliberately kept simple in the MVP
- No complex putaway optimization (rule-based scoring only; manual override always allowed).
- No ERP/accounting integration.
- No native app.
- Units are **cartons** only (no unit/pack-level stock).
