import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  History,
  Layers,
  Move,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { COUNTRY_COLORS, REALTIME_EVENTS } from '@basilur/shared';
import { apiRequest } from '../../lib/api';
import { useRealtime } from '../../lib/realtime';
import { useApp } from '../../store/AppContext';
import {
  WarehouseMapView,
  type MapBay,
  type MapColorMode,
  type MapElement,
  type MapLocation,
} from '../../components/WarehouseMapView';

interface MapResponse {
  warehouse: { id: string; widthM: number; lengthM: number; name: string };
  publishedVersion: { versionNo: number; elements: MapElement[] } | null;
  bays: MapBay[];
  locations: MapLocation[];
}

interface StockSearchResponse {
  count: number;
  matchingLocationIds: string[];
  pallets: Array<{
    id: string;
    lpn: string;
    fgPalletNo: string | null;
    isMixed: boolean;
    totalCartons: number;
    hasExpired: boolean;
    location?: { id: string; code: string } | null;
    lines: Array<{
      id: string;
      qtyCartons: number;
      jobNo: string | null;
      product: { itemCode: string; description: string; barcodes: Array<{ barcode: string }> };
      containerOrder?: { contNo: string; countryIso2: string; client?: { name: string } } | null;
      lot?: { lotCode: string; bestBefore: string | null } | null;
    }>;
  }>;
}

export const FindStockPage: React.FC = () => {
  const { activeWarehouseId, toast } = useApp();
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [query, setQuery] = useState('RU16-19-26');
  const [countryFilter, setCountryFilter] = useState('');
  const [mixedOnly, setMixedOnly] = useState(false);
  const [expiryOnly, setExpiryOnly] = useState(false);
  const [colorMode, setColorMode] = useState<MapColorMode>('COUNTRY');
  const [searchResult, setSearchResult] = useState<StockSearchResponse | null>(null);
  const [selectedLocId, setSelectedLocId] = useState<string | null>(null);

  // Modals: Move Pallet + Smart Allocation, History
  const [movingPallet, setMovingPallet] = useState<{
    id: string;
    lpn: string;
    countryIso2: string | null;
    containerOrderId: string | null;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<
    Array<{ locationId: string; code: string; score: number; reasons: string[] }>
  >([]);
  const [moveTargetId, setMoveTargetId] = useState('');
  const [historyModal, setHistoryModal] = useState<{
    lpn: string;
    rows: Array<{
      id: string;
      ts: string;
      type: string;
      qtyDelta: number;
      reason: string;
      fromLocation?: { code: string } | null;
      toLocation?: { code: string } | null;
      user?: { fullName: string } | null;
    }>;
  } | null>(null);

  const loadMap = useCallback(async () => {
    if (!activeWarehouseId) return;
    const mRes = await apiRequest<MapResponse>(`/warehouses/${activeWarehouseId}/map`);
    setMapData(mRes);
  }, [activeWarehouseId]);

  const runSearch = useCallback(async () => {
    if (!activeWarehouseId) return;
    const params = new URLSearchParams({ warehouseId: activeWarehouseId });
    if (query.trim()) params.set('q', query.trim());
    if (countryFilter) params.set('country', countryFilter);
    if (mixedOnly) params.set('mixed', 'true');
    if (expiryOnly) params.set('expiry', 'true');

    const res = await apiRequest<StockSearchResponse>(`/stock?${params.toString()}`);
    setSearchResult(res);
    if (res.matchingLocationIds.length > 0 && !selectedLocId) {
      setSelectedLocId(res.matchingLocationIds[0]);
    }
  }, [activeWarehouseId, query, countryFilter, mixedOnly, expiryOnly, selectedLocId]);

  useEffect(() => {
    void loadMap();
  }, [loadMap]);

  useEffect(() => {
    const t = setTimeout(() => {
      void runSearch();
    }, 180);
    return () => clearTimeout(t);
  }, [runSearch]);

  useRealtime(
    [REALTIME_EVENTS.STOCK_CHANGED, REALTIME_EVENTS.COUNT_ENTRY_CREATED],
    () => {
      void loadMap();
      void runSearch();
    },
    { warehouseId: activeWarehouseId },
  );

  const highlightedSet = useMemo(() => {
    const hasFilter = Boolean(query.trim() || countryFilter || mixedOnly || expiryOnly);
    return hasFilter ? new Set(searchResult?.matchingLocationIds ?? []) : new Set<string>();
  }, [query, countryFilter, mixedOnly, expiryOnly, searchResult]);

  const selectedLocation = useMemo(
    () => mapData?.locations.find((l) => l.id === selectedLocId) ?? null,
    [mapData, selectedLocId],
  );

  const openMoveModal = async (pal: MapLocation['pallets'][number]) => {
    const firstLine = pal.lines[0];
    const countryIso2 = firstLine?.containerOrder?.countryIso2 ?? null;
    const containerOrderId = firstLine?.containerOrder?.id ?? null;
    setMovingPallet({ id: pal.id, lpn: pal.lpn, countryIso2, containerOrderId });
    setMoveTargetId('');
    try {
      const res = await apiRequest<{
        suggestions: Array<{ locationId: string; code: string; score: number; reasons: string[] }>;
      }>('/allocation/suggest', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: activeWarehouseId,
          countryIso2,
          containerOrderId,
          jobNo: firstLine?.jobNo ?? null,
        }),
      });
      setSuggestions(res.suggestions);
      if (res.suggestions[0]) setMoveTargetId(res.suggestions[0].locationId);
    } catch {
      setSuggestions([]);
    }
  };

  const confirmMove = async () => {
    if (!movingPallet || !moveTargetId) return;
    try {
      await apiRequest(`/pallets/${movingPallet.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ toLocationId: moveTargetId }),
      });
      toast(`Moved ${movingPallet.lpn} successfully`, 'success');
      setMovingPallet(null);
      await loadMap();
      await runSearch();
      setSelectedLocId(moveTargetId);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Move failed', 'error');
    }
  };

  const openHistory = async (palletId: string, lpn: string) => {
    try {
      const res = await apiRequest<{ movements: NonNullable<typeof historyModal>['rows'] }>(
        `/pallets/${palletId}/history`,
      );
      setHistoryModal({ lpn, rows: res.movements });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load history', 'error');
    }
  };

  const handleQuickSplit = async (palletId: string, lineId: string, qty: number) => {
    try {
      const res = await apiRequest<{ newPallet: { lpn: string } }>(`/pallets/${palletId}/split`, {
        method: 'POST',
        body: JSON.stringify({ lineId, qtyCartons: qty }),
      });
      toast(`Split line into clean pallet ${res.newPallet.lpn}`, 'success');
      await loadMap();
      await runSearch();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Split failed', 'error');
    }
  };

  const emptyActiveLocations = useMemo(
    () =>
      (mapData?.locations ?? []).filter(
        (l) => l.status === 'ACTIVE' && l.pallets.length === 0,
      ),
    [mapData],
  );

  return (
    <main className="page-content">
      {/* Search Bar & Quick Filter Chips */}
      <div className="stack-sm">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="search-box">
            <Search size={17} className="search-icon" />
            <input
              className="input"
              placeholder="Search Container# (RU16-19-26), Client, Product, ITF-14, Pallet..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ position: 'absolute', right: 4 }}
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="segmented" role="tablist" aria-label="Map view color mode">
            <button
              type="button"
              className={colorMode === 'COUNTRY' ? 'active' : ''}
              onClick={() => setColorMode('COUNTRY')}
            >
              By Country
            </button>
            <button
              type="button"
              className={colorMode === 'OCCUPANCY' ? 'active' : ''}
              onClick={() => setColorMode('OCCUPANCY')}
            >
              Occupancy
            </button>
            <button
              type="button"
              className={colorMode === 'EXPIRY' ? 'active' : ''}
              onClick={() => setColorMode('EXPIRY')}
            >
              Expiry Risk
            </button>
          </div>
        </div>

        <div className="row-wrap">
          {(['RU', 'US', 'DE', 'PL'] as const).map((iso) => (
            <button
              key={iso}
              type="button"
              className={`chip ${countryFilter === iso ? 'active' : ''}`}
              onClick={() => setCountryFilter((c) => (c === iso ? '' : iso))}
            >
              <span
                className="legend-swatch"
                style={{
                  background: COUNTRY_COLORS[iso].color,
                  borderRadius: '50%',
                  marginRight: 0,
                }}
              />
              {COUNTRY_COLORS[iso].name}
            </button>
          ))}
          <button
            type="button"
            className={`chip ${mixedOnly ? 'active' : ''}`}
            onClick={() => setMixedOnly((v) => !v)}
          >
            <Layers size={13} />
            Mixed Pallets
          </button>
          <button
            type="button"
            className={`chip ${expiryOnly ? 'active' : ''}`}
            onClick={() => setExpiryOnly((v) => !v)}
          >
            <AlertTriangle size={13} />
            Expiry Risk
          </button>

          {searchResult && (
            <span className="badge badge-info" style={{ marginLeft: 'auto' }}>
              {searchResult.count} matching pallet{searchResult.count === 1 ? '' : 's'} ·{' '}
              {searchResult.matchingLocationIds.length} slot
              {searchResult.matchingLocationIds.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>

      {/* Interactive Map + Right Slide-Over Detail Drawer */}
      <section className="search-split">
        <div className="card stack">
          <div className="row-between">
            <h2 className="section-title">
              {mapData?.warehouse.name ?? 'Warehouse'} · View: {colorMode}
            </h2>
            <div className="map-legend">
              <span>
                <i className="legend-swatch" style={{ background: '#10B981' }} />
                Russia
              </span>
              <span>
                <i className="legend-swatch" style={{ background: '#3B82F6' }} />
                USA
              </span>
              <span>
                <i className="legend-swatch" style={{ background: '#F59E0B' }} />
                EU
              </span>
              <span>
                <i
                  className="legend-swatch"
                  style={{
                    background:
                      'repeating-linear-gradient(45deg,#FEF3C7,#FEF3C7 3px,#D97706 3px,#D97706 5px)',
                  }}
                />
                Mixed
              </span>
              <span>
                <i className="legend-swatch" style={{ background: '#2563EB', borderRadius: '50%' }} />
                Match ({highlightedSet.size})
              </span>
            </div>
          </div>

          {mapData?.publishedVersion && (
            <WarehouseMapView
              widthM={mapData.warehouse.widthM}
              lengthM={mapData.warehouse.lengthM}
              elements={mapData.publishedVersion.elements}
              bays={mapData.bays}
              locations={mapData.locations}
              colorMode={colorMode}
              selectedLocationId={selectedLocId}
              highlightedLocationIds={highlightedSet}
              onSelectLocation={(loc) => setSelectedLocId(loc.id)}
            />
          )}

          {/* Matching Pallets Table beneath map */}
          {searchResult && searchResult.pallets.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Pallet</th>
                    <th>Container / Client</th>
                    <th>Product</th>
                    <th>Cartons</th>
                    <th>Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResult.pallets.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => p.location?.id && setSelectedLocId(p.location.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="mono-code">{p.location?.code ?? '—'}</td>
                      <td>
                        <strong className="mono-code">{p.lpn}</strong>
                        {p.fgPalletNo && (
                          <div className="text-xs text-muted">FG #{p.fgPalletNo}</div>
                        )}
                      </td>
                      <td>
                        {p.lines.map((l) => (
                          <div key={l.id} className="text-xs">
                            <strong>{l.containerOrder?.contNo ?? '—'}</strong> ·{' '}
                            {l.containerOrder?.client?.name ?? ''}
                          </div>
                        ))}
                      </td>
                      <td>
                        {p.lines.map((l) => (
                          <div key={l.id} className="text-xs">
                            <span className="mono-code">{l.product.itemCode}</span> ·{' '}
                            {l.product.description}
                          </div>
                        ))}
                      </td>
                      <td className="tnum" style={{ fontWeight: 700 }}>
                        {p.totalCartons}
                      </td>
                      <td>
                        <div className="row-wrap">
                          {p.isMixed && <span className="badge badge-warning">Mixed</span>}
                          {p.hasExpired && <span className="badge badge-danger">Expired</span>}
                          {!p.isMixed && !p.hasExpired && (
                            <span className="badge badge-success">OK</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Detail Drawer (matches 03_stock_search_map.jpg) */}
        <aside className="card stack">
          {!selectedLocation ? (
            <div className="stack-sm">
              <h2 className="section-title">Slot Inspector</h2>
              <p className="text-muted">
                Click any slot on the warehouse map (or any row in the search results) to inspect
                its pallets, client orders, best-before dates, and move options.
              </p>
            </div>
          ) : (
            <div className="stack">
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <h2 className="section-title mono-code" style={{ fontSize: 18 }}>
                    Slot {selectedLocation.code}
                  </h2>
                  <span
                    className={`badge ${
                      selectedLocation.status === 'BLOCKED'
                        ? 'badge-neutral'
                        : selectedLocation.pallets.length > 0
                          ? 'badge-success'
                          : 'badge-info'
                    }`}
                  >
                    {selectedLocation.status === 'BLOCKED'
                      ? 'Blocked'
                      : selectedLocation.pallets.length > 0
                        ? 'Stored'
                        : 'Empty'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setSelectedLocId(null)}
                >
                  <X size={16} />
                </button>
              </div>

              {selectedLocation.zone && (
                <div className="text-xs text-muted">
                  Zone: <strong>{selectedLocation.zone.name}</strong> · Type:{' '}
                  {selectedLocation.type}
                </div>
              )}

              {selectedLocation.pallets.length === 0 ? (
                <p className="text-muted">
                  This slot is currently empty and available for putaway or relocation.
                </p>
              ) : (
                selectedLocation.pallets.map((pal) => (
                  <div
                    key={pal.id}
                    className="stack-sm"
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-border-subtle)',
                      background: 'var(--color-bg-canvas)',
                    }}
                  >
                    <div className="row-between">
                      <div>
                        <strong className="mono-code" style={{ fontSize: 15 }}>
                          Pallet {pal.lpn}
                        </strong>
                        {pal.fgPalletNo && (
                          <div className="text-xs text-muted">FG Label #{pal.fgPalletNo}</div>
                        )}
                      </div>
                      {pal.isMixed && <span className="badge badge-warning">Mixed Pallet</span>}
                    </div>

                    {pal.lines.map((line) => {
                      const bb = line.lot?.bestBefore
                        ? line.lot.bestBefore.slice(0, 10)
                        : null;
                      const expired = bb ? new Date(bb) < new Date() : false;
                      return (
                        <div
                          key={line.id}
                          className="card card-compact stack-sm"
                          style={{ gap: 6 }}
                        >
                          <div className="row-wrap">
                            {line.containerOrder && (
                              <span className="badge badge-info">
                                {line.containerOrder.contNo} ·{' '}
                                {line.containerOrder.country?.name ?? line.containerOrder.countryIso2}
                              </span>
                            )}
                            {line.jobNo && (
                              <span className="badge badge-neutral">Job {line.jobNo}</span>
                            )}
                          </div>

                          <div style={{ fontWeight: 600, fontSize: 14 }}>
                            <span className="mono-code">{line.product.itemCode}</span> ·{' '}
                            {line.product.description}
                          </div>

                          {line.product.barcodes[0] && (
                            <div className="mono-code text-xs text-muted">
                              ITF-14: {line.product.barcodes[0].barcode}
                            </div>
                          )}

                          <div className="row-between">
                            <span style={{ fontSize: 20, fontWeight: 700 }} className="tnum">
                              {line.qtyCartons} Cartons
                            </span>
                            {bb && (
                              <span
                                className={`badge ${expired ? 'badge-danger' : 'badge-success'}`}
                              >
                                <Calendar size={12} />
                                {expired ? `EXPIRED ${bb}` : `BB ${bb}`}
                              </span>
                            )}
                          </div>

                          {pal.isMixed && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleQuickSplit(pal.id, line.id, line.qtyCartons)}
                            >
                              <Layers size={13} />
                              Split This Line to Clean Pallet
                            </button>
                          )}
                        </div>
                      );
                    })}

                    <div className="row" style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => void openMoveModal(pal)}
                      >
                        <Move size={15} />
                        <span>Move Pallet</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void openHistory(pal.id, pal.lpn)}
                      >
                        <History size={15} />
                        <span>History</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      </section>

      {/* Smart Allocation Move Pallet Modal */}
      {movingPallet && (
        <div className="modal-backdrop" onClick={() => setMovingPallet(null)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <h2 className="section-title">Move Pallet {movingPallet.lpn}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setMovingPallet(null)}
              >
                <X size={16} />
              </button>
            </div>

            {suggestions.length > 0 && (
              <div className="stack-sm">
                <div className="row" style={{ gap: 6 }}>
                  <Sparkles size={15} color="var(--color-brand-primary)" />
                  <span className="label-sm">Smart Allocation Top Recommendations</span>
                </div>
                {suggestions.slice(0, 3).map((s) => (
                  <button
                    key={s.locationId}
                    type="button"
                    className="list-item-row"
                    style={{
                      borderColor:
                        moveTargetId === s.locationId ? 'var(--color-brand-primary)' : undefined,
                      background:
                        moveTargetId === s.locationId ? 'var(--color-brand-soft)' : undefined,
                      textAlign: 'left',
                    }}
                    onClick={() => setMoveTargetId(s.locationId)}
                  >
                    <div>
                      <strong className="mono-code">{s.code}</strong>
                      <div className="text-xs text-muted">{s.reasons.join(' · ')}</div>
                    </div>
                    <span className="badge badge-brand">Score {s.score}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="field">
              <label>Or pick any available slot manually</label>
              <select
                className="select mono-code"
                value={moveTargetId}
                onChange={(e) => setMoveTargetId(e.target.value)}
              >
                <option value="">Select destination slot...</option>
                {emptyActiveLocations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} {l.zone ? `(${l.zone.name})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="row-between">
              <button type="button" className="btn btn-secondary" onClick={() => setMovingPallet(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!moveTargetId}
                onClick={() => void confirmMove()}
              >
                <ArrowRight size={15} />
                <span>Confirm Move</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Movement History Modal */}
      {historyModal && (
        <div className="modal-backdrop" onClick={() => setHistoryModal(null)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <h2 className="section-title">Audit History · {historyModal.lpn}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setHistoryModal(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="stack-sm">
              {historyModal.rows.map((m) => (
                <div key={m.id} className="list-item-row">
                  <div className="stack-sm" style={{ gap: 2 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="badge badge-neutral">{m.type}</span>
                      <span className="mono-code text-xs">
                        {m.fromLocation?.code ?? 'IN'} → {m.toLocation?.code ?? 'OUT'}
                      </span>
                    </div>
                    <div className="text-xs">{m.reason}</div>
                    <div className="text-xs text-muted">
                      {new Date(m.ts).toLocaleString()} · {m.user?.fullName ?? 'System'}
                    </div>
                  </div>
                </div>
              ))}
              {historyModal.rows.length === 0 && (
                <p className="text-muted">No movement entries recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
