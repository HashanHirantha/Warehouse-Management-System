import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import { REALTIME_EVENTS } from '@basilur/shared';
import { apiRequest, downloadExcelReport } from '../../lib/api';
import { useRealtime } from '../../lib/realtime';
import { useApp } from '../../store/AppContext';
import {
  WarehouseMapView,
  type MapBay,
  type MapElement,
  type MapLocation,
} from '../../components/WarehouseMapView';

interface CountSummaryResponse {
  session: { id: string; name: string; status: string; warehouseId: string };
  kpis: {
    doneLocations: number;
    totalLocations: number;
    progressPct: number;
    palletsRecorded: number;
    totalCartons: number;
    activeCountersCount: number;
    activeCounters: string[];
    exceptionsCount: number;
  };
  countryTotals: Array<{
    iso2: string;
    name: string;
    color: string;
    cartons: number;
    pallets: number;
  }>;
  exceptions: Array<{
    id: string;
    kind: string;
    severity: string;
    title: string;
    locationCode: string;
    timestamp: string;
  }>;
  liveFeed: Array<{
    id: string;
    createdAt: string;
    userName: string;
    locationCode: string;
    lpn: string;
    fgPalletNo: string | null;
    totalCartons: number;
    contNo: string | null;
    productCode: string | null;
    isMixed: boolean;
  }>;
}

interface MapResponse {
  warehouse: { id: string; widthM: number; lengthM: number; name: string };
  publishedVersion: { versionNo: number; elements: MapElement[] } | null;
  bays: MapBay[];
  locations: MapLocation[];
}

export const LiveDashboardPage: React.FC = () => {
  const { activeWarehouseId, user, toast } = useApp();
  const [sessionId, setSessionId] = useState<string>('');
  const [summary, setSummary] = useState<CountSummaryResponse | null>(null);
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<MapLocation | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!activeWarehouseId) return;
    try {
      const sessRes = await apiRequest<{ sessions: Array<{ id: string; name: string; status: string }> }>(
        `/count-sessions?warehouseId=${activeWarehouseId}`,
      );
      const activeSess =
        sessRes.sessions.find((s) => s.status === 'ACTIVE') ?? sessRes.sessions[0] ?? null;
      const sid = activeSess?.id ?? '';
      setSessionId(sid);

      const [mRes, sumRes] = await Promise.all([
        apiRequest<MapResponse>(
          `/warehouses/${activeWarehouseId}/map${sid ? `?sessionId=${sid}` : ''}`,
        ),
        sid
          ? apiRequest<CountSummaryResponse>(`/count-sessions/${sid}/summary`)
          : Promise.resolve(null),
      ]);
      setMapData(mRes);
      setSummary(sumRes);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeWarehouseId, toast]);

  useEffect(() => {
    setLoading(true);
    void loadData();
  }, [loadData]);

  const { connected } = useRealtime(
    [
      REALTIME_EVENTS.COUNT_ENTRY_CREATED,
      REALTIME_EVENTS.COUNT_LOCATION_STATUS,
      REALTIME_EVENTS.STOCK_CHANGED,
      REALTIME_EVENTS.LAYOUT_PUBLISHED,
      REALTIME_EVENTS.BAY_STATUS_CHANGED,
    ],
    () => {
      void loadData();
    },
    { warehouseId: activeWarehouseId, sessionId },
  );

  const handleRequestRecount = async (loc: MapLocation) => {
    if (!sessionId) return;
    try {
      await apiRequest(`/count-sessions/${sessionId}/locations/${loc.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'RECOUNT' }),
      });
      toast(`Recount requested for slot ${loc.code}`, 'success');
      setSelectedSlot(null);
      void loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to request recount', 'error');
    }
  };

  const handleToggleBayStatus = async (bay: MapBay) => {
    const nextStatus = bay.status === 'ACTIVE' ? 'MAINTENANCE' : 'ACTIVE';
    try {
      await apiRequest(`/bays/${bay.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, currentActivity: 'IDLE' }),
      });
      toast(`${bay.code} set to ${nextStatus}`, 'success');
      void loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update bay', 'error');
    }
  };

  const handleExport = async () => {
    try {
      await downloadExcelReport(activeWarehouseId);
      toast('Excel report downloaded', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const handleCreateSession = async () => {
    if (!activeWarehouseId) return;
    try {
      await apiRequest('/count-sessions', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: activeWarehouseId,
          name: `Stock Count — ${new Date().toISOString().slice(0, 10)}`,
          type: 'FULL',
        }),
      });
      toast('New live stock count session started!', 'success');
      void loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start session', 'error');
    }
  };

  if (loading && !mapData) {
    return (
      <main className="page-content">
        <div className="card">Loading live warehouse dashboard...</div>
      </main>
    );
  }

  return (
    <main className="page-content">
      {/* Header Row */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h1 className="page-title">{summary?.session.name ?? 'Warehouse Overview'}</h1>
          <span className="badge badge-live">
            <span className="pulse-dot" />
            {connected ? 'LIVE' : 'SYNCING'}
          </span>
        </div>

        <div className="row">
          {summary && (
            <span className="badge badge-neutral">
              <Users size={14} />
              {summary.kpis.activeCountersCount} Active Counters
            </span>
          )}
          {!summary && (user?.role === 'ADMIN' || user?.role === 'SUPERVISOR') && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateSession}>
              Start Count Session
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadData()}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleExport()}>
            <Download size={14} />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* 4 Crisp KPI Cards */}
      <section className="kpi-grid" aria-label="Stock Count KPIs">
        <div className="kpi-card">
          <span className="kpi-label">Locations Counted</span>
          <div className="kpi-value">
            {summary ? `${summary.kpis.doneLocations} / ${summary.kpis.totalLocations}` : '—'}
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${summary?.kpis.progressPct ?? 0}%` }}
            />
          </div>
          <span className="kpi-sub">{summary?.kpis.progressPct ?? 0}% Complete</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Pallets Recorded</span>
          <div className="kpi-value">{summary?.kpis.palletsRecorded.toLocaleString() ?? 0}</div>
          <span className="kpi-sub">Tracked with LPN & FG label</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Total Cartons</span>
          <div className="kpi-value">{summary?.kpis.totalCartons.toLocaleString() ?? 0}</div>
          <span className="kpi-sub">Across all active client orders</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Exceptions</span>
          <div className="row">
            <div className="kpi-value">{summary?.kpis.exceptionsCount ?? 0}</div>
            {(summary?.kpis.exceptionsCount ?? 0) > 0 && (
              <span className="badge badge-warning">
                <AlertTriangle size={12} /> Needs Review
              </span>
            )}
          </div>
          <span className="kpi-sub">Duplicates, expired lots & recounts</span>
        </div>
      </section>

      {/* Main Split: Live Map + Country Totals on Left, Exceptions + Activity Feed on Right */}
      <section className="dashboard-split">
        <div className="stack">
          <div className="card stack">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <h2 className="section-title">Live Warehouse Map</h2>
              <div className="map-legend">
                <span>
                  <i className="legend-swatch" style={{ background: '#10B981' }} />
                  Done
                </span>
                <span>
                  <i
                    className="legend-swatch"
                    style={{ background: '#ECFDF5', border: '1px solid #6EE7B7' }}
                  />
                  Empty
                </span>
                <span>
                  <i className="legend-swatch" style={{ background: '#2563EB' }} />
                  Counting
                </span>
                <span>
                  <i
                    className="legend-swatch"
                    style={{ background: '#F1F5F9', border: '1px solid #CBD5E1' }}
                  />
                  Pending
                </span>
                <span>
                  <i className="legend-swatch" style={{ background: '#F59E0B' }} />
                  Recount
                </span>
              </div>
            </div>

            {mapData?.publishedVersion ? (
              <WarehouseMapView
                widthM={mapData.warehouse.widthM}
                lengthM={mapData.warehouse.lengthM}
                elements={mapData.publishedVersion.elements}
                bays={mapData.bays}
                locations={mapData.locations}
                colorMode={summary ? 'COUNT' : 'COUNTRY'}
                selectedLocationId={selectedSlot?.id}
                onSelectLocation={setSelectedSlot}
              />
            ) : (
              <div className="text-muted">No published layout yet. Open Layout Designer to publish v1.</div>
            )}

            {/* Selected Slot Quick Bar */}
            {selectedSlot && (
              <div className="list-item-row" style={{ background: 'var(--color-brand-soft)' }}>
                <div>
                  <strong className="mono-code">{selectedSlot.code}</strong> · Status:{' '}
                  <span className="badge badge-neutral">{selectedSlot.countStatus}</span> ·{' '}
                  {selectedSlot.totalCartons} cartons ({selectedSlot.pallets.length} pallet)
                </div>
                <div className="row">
                  {(user?.role === 'ADMIN' || user?.role === 'SUPERVISOR') && sessionId && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleRequestRecount(selectedSlot)}
                    >
                      <RotateCcw size={13} />
                      Request Recount
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedSlot(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Totals by Country */}
          <div className="card stack-sm">
            <h2 className="section-title">Live Totals by Country</h2>
            <div className="row-wrap">
              {(summary?.countryTotals ?? []).map((ct) => (
                <div
                  key={ct.iso2}
                  className="badge badge-neutral"
                  style={{ padding: '8px 14px', fontSize: 13 }}
                >
                  <span
                    className="legend-swatch"
                    style={{ background: ct.color, borderRadius: '50%' }}
                  />
                  <strong>{ct.name}</strong>
                  <span className="tnum">{ct.cartons.toLocaleString()} ctns</span>
                  <span className="text-muted">({ct.pallets} pal)</span>
                </div>
              ))}
            </div>
          </div>

          {/* Live Unified Bays Status Bar */}
          {mapData && mapData.bays.length > 0 && (
            <div className="card stack-sm">
              <div className="row-between">
                <h2 className="section-title">
                  Active Store Bays ({mapData.bays.length}) — Receiving & Sending
                </h2>
                <span className="text-xs text-muted">
                  Add/remove bays anytime in Layout Designer
                </span>
              </div>
              <div className="row-wrap">
                {mapData.bays.map((b) => (
                  <div
                    key={b.id}
                    className="list-item-row"
                    style={{ minWidth: 220, flex: '1 1 220px' }}
                  >
                    <div>
                      <div className="row" style={{ gap: 6 }}>
                        <ArrowUpDown size={14} color="var(--color-brand-primary)" />
                        <strong className="mono-code">{b.code}</strong>
                        <span
                          className={`badge ${
                            b.status === 'ACTIVE'
                              ? 'badge-success'
                              : b.status === 'BUSY'
                                ? 'badge-info'
                                : 'badge-danger'
                          }`}
                        >
                          {b.status}
                        </span>
                      </div>
                      <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                        {b.currentContainerOrder
                          ? `Container ${b.currentContainerOrder.contNo}`
                          : 'Unified In / Out · Ready'}
                      </div>
                    </div>
                    {(user?.role === 'ADMIN' || user?.role === 'SUPERVISOR') && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleToggleBayStatus(b)}
                      >
                        {b.status === 'ACTIVE' ? 'Maint.' : 'Activate'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Exceptions + Live Activity Feed */}
        <div className="stack">
          <div className="card stack-sm">
            <div className="row-between">
              <h2 className="section-title">Needs Review</h2>
              <span className="badge badge-warning">{summary?.exceptions.length ?? 0}</span>
            </div>

            {!summary || summary.exceptions.length === 0 ? (
              <p className="text-muted">No active exceptions — all counted slots look clean.</p>
            ) : (
              summary.exceptions.map((ex) => (
                <div key={ex.id} className="list-item-row">
                  <div className="stack-sm" style={{ gap: 4 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <AlertTriangle size={15} color="var(--color-warning-dark)" />
                      <span style={{ fontWeight: 600, fontSize: 13.5 }}>{ex.title}</span>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="badge badge-warning">{ex.kind}</span>
                      <span className="mono-code text-xs text-muted">Slot {ex.locationCode}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card stack-sm">
            <div className="row-between">
              <h2 className="section-title">Live Activity Feed</h2>
              <span className="text-xs text-muted">Auto-updating</span>
            </div>

            <div className="stack-sm">
              {(summary?.liveFeed ?? []).slice(0, 10).map((f) => (
                <div key={f.id} className="list-item-row" style={{ padding: '9px 11px' }}>
                  <div style={{ fontSize: 13 }}>
                    <span className="mono-code text-muted">
                      {new Date(f.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>{' '}
                    · <strong>{f.userName}</strong> ·{' '}
                    <span className="mono-code">{f.locationCode}</span> ·{' '}
                    <strong style={{ color: 'var(--color-brand-primary)' }}>
                      +{f.totalCartons} ctns
                    </strong>{' '}
                    {f.contNo && <span className="text-muted">({f.contNo})</span>}
                  </div>
                </div>
              ))}
              {(summary?.liveFeed ?? []).length === 0 && (
                <p className="text-muted">No scan entries recorded in this session yet.</p>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
