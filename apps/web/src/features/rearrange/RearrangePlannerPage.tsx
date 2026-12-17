import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Play,
  RefreshCw,
} from 'lucide-react';
import { COUNTRY_COLORS, REALTIME_EVENTS, type RearrangementPlanResult } from '@basilur/shared';
import { apiRequest } from '../../lib/api';
import { useRealtime } from '../../lib/realtime';
import { useApp } from '../../store/AppContext';
import {
  WarehouseMapView,
  type MapBay,
  type MapElement,
  type MapLocation,
} from '../../components/WarehouseMapView';

interface ReleasedPlan {
  id: string;
  name: string;
  status: string;
  tasks: Array<{
    id: string;
    sequence: number;
    kind: string;
    palletId: string;
    fromLocationId: string;
    toLocationId: string | null;
    countryIso2: string | null;
    status: string;
    note: string;
    estimatedMin: number;
    pallet: { lpn: string };
  }>;
}

interface MapResponse {
  warehouse: { id: string; widthM: number; lengthM: number };
  publishedVersion: { versionNo: number; elements: MapElement[] } | null;
  bays: MapBay[];
  locations: MapLocation[];
}

export const RearrangePlannerPage: React.FC = () => {
  const { activeWarehouseId, user, toast } = useApp();
  const [preview, setPreview] = useState<RearrangementPlanResult | null>(null);
  const [released, setReleased] = useState<ReleasedPlan | null>(null);
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!activeWarehouseId) return;
    try {
      const [planRes, mRes] = await Promise.all([
        apiRequest<{ preview: RearrangementPlanResult; releasedPlan: ReleasedPlan | null }>(
          `/rearrange/preview/${activeWarehouseId}`,
        ),
        apiRequest<MapResponse>(`/warehouses/${activeWarehouseId}/map`),
      ]);
      setPreview(planRes.preview);
      setReleased(planRes.releasedPlan);
      setMapData(mRes);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load rearrangement planner', 'error');
    }
  }, [activeWarehouseId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtime(
    [REALTIME_EVENTS.STOCK_CHANGED, REALTIME_EVENTS.TASK_UPDATED],
    () => void load(),
    { warehouseId: activeWarehouseId },
  );

  // Build simulated AFTER locations so the supervisor sees the exact Before vs After impact visually!
  const simulatedAfterLocations = useMemo(() => {
    if (!mapData || !preview) return [];
    const cloned = mapData.locations.map((l) => ({
      ...l,
      pallets: [...l.pallets],
    }));
    const byId = new Map(cloned.map((l) => [l.id, l]));

    for (const task of preview.tasks) {
      if (task.kind === 'MOVE_TO_ZONE' && task.toLocationId) {
        const src = byId.get(task.fromLocationId);
        const dst = byId.get(task.toLocationId);
        if (src && dst) {
          const pal = src.pallets.find((p) => p.id === task.palletId);
          if (pal) {
            src.pallets = src.pallets.filter((p) => p.id !== task.palletId);
            dst.pallets = [...dst.pallets, pal];
            dst.primaryCountryIso2 = task.countryIso2;
            dst.isMixed = false;
            if (src.pallets.length === 0) {
              src.primaryCountryIso2 = null;
              src.isMixed = false;
            }
          }
        }
      }
    }
    return cloned;
  }, [mapData, preview]);

  const locCodeById = useMemo(
    () => new Map((mapData?.locations ?? []).map((l) => [l.id, l.code])),
    [mapData],
  );

  const handleRelease = async () => {
    if (!activeWarehouseId) return;
    setBusy(true);
    try {
      await apiRequest(`/rearrange/release/${activeWarehouseId}`, { method: 'POST' });
      toast('Move tasks released to warehouse operators!', 'success');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Release failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    setBusy(true);
    try {
      await apiRequest(`/move-tasks/${taskId}/complete`, { method: 'POST' });
      toast('Move task completed & stock updated live!', 'success');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not complete task', 'error');
    } finally {
      setBusy(false);
    }
  };

  const gain = (preview?.afterAlignmentPct ?? 0) - (preview?.beforeAlignmentPct ?? 0);
  const canRelease = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR';

  return (
    <main className="page-content">
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Country-Wise Re-Arrangement Plan</h1>
          <p className="page-subtitle">
            Organize mixed post-count inventory into clean destination country zones
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
            <RefreshCw size={14} />
            <span>Recalculate</span>
          </button>
          {canRelease && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || (preview?.plannedMoves ?? 0) === 0}
              onClick={() => void handleRelease()}
            >
              <Play size={15} />
              <span>Release {preview?.plannedMoves ?? 0} Move Tasks</span>
            </button>
          )}
        </div>
      </div>

      {/* 3 KPI Cards (matches 04_country_rearrangement_planner.jpg) */}
      <section className="kpi-grid-3">
        <div className="kpi-card">
          <span className="kpi-label">Zone Alignment</span>
          <div className="row">
            <div className="kpi-value">
              {preview ? `${preview.beforeAlignmentPct}% → ${preview.afterAlignmentPct}%` : '—'}
            </div>
            {gain > 0 && <span className="badge badge-success">+{gain}%</span>}
          </div>
          <span className="kpi-sub">Pallets stored inside target country zone</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Planned Moves</span>
          <div className="kpi-value">{preview?.plannedMoves ?? 0} Pallets</div>
          <span className="kpi-sub">
            Estimated duration: ~{preview?.estimatedTotalMinutes ?? 0} min
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Mixed Pallets to Split</span>
          <div className="row">
            <div className="kpi-value">{preview?.mixedPalletsToSplit ?? 0} Pallets</div>
            {(preview?.mixedPalletsToSplit ?? 0) > 0 && (
              <span className="badge badge-warning">
                <AlertTriangle size={12} /> Split First
              </span>
            )}
          </div>
          <span className="kpi-sub">Multi-client pallets flagged before relocation</span>
        </div>
      </section>

      {/* Main Split: Before/After Map Comparison + Move Task Queue */}
      <section className="planner-split">
        <div className="card stack">
          <div>
            <h2 className="section-title">Warehouse Floor Layout Comparison</h2>
            <p className="text-xs text-muted">
              Simulated relocation plan grouping stock into Russia, USA, and EU zones
            </p>
          </div>

          {mapData?.publishedVersion && (
            <div className="before-after-grid">
              <div className="stack-sm">
                <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 13 }}>
                  BEFORE (Current — {preview?.beforeAlignmentPct ?? 0}%)
                </div>
                <WarehouseMapView
                  widthM={mapData.warehouse.widthM}
                  lengthM={mapData.warehouse.lengthM}
                  elements={mapData.publishedVersion.elements}
                  bays={mapData.bays}
                  locations={mapData.locations}
                  colorMode="COUNTRY"
                  compact
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: '1px solid var(--color-border-default)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--color-bg-surface)',
                  }}
                >
                  <ArrowRight size={17} />
                </div>
              </div>

              <div className="stack-sm">
                <div
                  style={{
                    textAlign: 'center',
                    fontWeight: 700,
                    fontSize: 13,
                    color: 'var(--color-brand-primary)',
                  }}
                >
                  AFTER (Country-Wise — {preview?.afterAlignmentPct ?? 0}%)
                </div>
                <WarehouseMapView
                  widthM={mapData.warehouse.widthM}
                  lengthM={mapData.warehouse.lengthM}
                  elements={mapData.publishedVersion.elements}
                  bays={mapData.bays}
                  locations={simulatedAfterLocations}
                  colorMode="COUNTRY"
                  compact
                />
              </div>
            </div>
          )}

          <div className="map-legend" style={{ justifyContent: 'center' }}>
            <span>
              <i className="legend-swatch" style={{ background: '#10B981', borderRadius: '50%' }} />
              Russia Zone (Block A)
            </span>
            <span>
              <i className="legend-swatch" style={{ background: '#3B82F6', borderRadius: '50%' }} />
              USA Zone (Block B)
            </span>
            <span>
              <i className="legend-swatch" style={{ background: '#F59E0B', borderRadius: '50%' }} />
              EU Zone (Block C / Rack R1)
            </span>
            <span>
              <i
                className="legend-swatch"
                style={{
                  background:
                    'repeating-linear-gradient(45deg,#FEF3C7,#FEF3C7 3px,#D97706 3px,#D97706 5px)',
                }}
              />
              Mixed Pallet (Split First)
            </span>
          </div>
        </div>

        {/* Right: Priority Move Task Queue */}
        <div className="card stack-sm">
          <div className="row-between">
            <h2 className="section-title">
              {released ? 'Active Move Task Queue' : 'Planned Move Queue (Preview)'}
            </h2>
            <span className="badge badge-neutral">
              {released
                ? `${released.tasks.filter((t) => t.status === 'OPEN').length} open`
                : `${preview?.tasks.length ?? 0} tasks`}
            </span>
          </div>

          <div className="stack-sm" style={{ maxHeight: 480, overflowY: 'auto' }}>
            {released
              ? released.tasks.map((t) => {
                  const cInfo = t.countryIso2 ? COUNTRY_COLORS[t.countryIso2] : null;
                  const fromCode = locCodeById.get(t.fromLocationId) ?? t.fromLocationId;
                  const toCode = t.toLocationId ? locCodeById.get(t.toLocationId) ?? t.toLocationId : null;
                  return (
                    <div
                      key={t.id}
                      className="list-item-row"
                      style={{ opacity: t.status === 'DONE' ? 0.55 : 1 }}
                    >
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <div className="row" style={{ gap: 6 }}>
                          {t.kind === 'SPLIT_MIXED' ? (
                            <span className="badge badge-warning">Split First</span>
                          ) : (
                            <span
                              className="badge"
                              style={{
                                background: cInfo?.bg ?? '#E2E8F0',
                                color: cInfo?.color ?? '#334155',
                              }}
                            >
                              {cInfo?.name ?? t.countryIso2}
                            </span>
                          )}
                          <strong className="mono-code">{t.pallet.lpn}</strong>
                        </div>
                        <div className="text-xs mono-code">
                          {toCode ? `${fromCode} → ${toCode}` : `Slot ${fromCode} · Split mixed pallet`}
                        </div>
                      </div>

                      {t.status === 'DONE' ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={13} /> Done
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => void handleCompleteTask(t.id)}
                        >
                          Execute
                        </button>
                      )}
                    </div>
                  );
                })
              : (preview?.tasks ?? []).map((t) => {
                  const cInfo = t.countryIso2 ? COUNTRY_COLORS[t.countryIso2] : null;
                  return (
                    <div key={t.sequence} className="list-item-row">
                      <div className="stack-sm" style={{ gap: 4 }}>
                        <div className="row" style={{ gap: 6 }}>
                          {t.kind === 'SPLIT_MIXED' ? (
                            <span className="badge badge-warning">Split First</span>
                          ) : (
                            <span
                              className="badge"
                              style={{
                                background: cInfo?.bg ?? '#E2E8F0',
                                color: cInfo?.color ?? '#334155',
                              }}
                            >
                              {cInfo?.name ?? t.countryIso2}
                            </span>
                          )}
                          <strong className="mono-code">{t.lpn}</strong>
                        </div>
                        <div className="text-xs mono-code">
                          {t.toCode
                            ? `${t.fromCode} → ${t.toCode}`
                            : `Slot ${t.fromCode} · ${t.note}`}
                        </div>
                      </div>
                      <span className="text-xs text-muted">{t.estimatedMinutes} min</span>
                    </div>
                  );
                })}

            {!released && (preview?.tasks.length ?? 0) === 0 && (
              <p className="text-muted">All pallets are already aligned inside their country zones!</p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};
