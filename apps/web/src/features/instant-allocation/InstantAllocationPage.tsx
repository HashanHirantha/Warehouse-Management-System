import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Grid,
  MapPin,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../store/AppContext';
import {
  WarehouseMapView,
  type MapBay,
  type MapElement,
  type MapLocation,
} from '../../components/WarehouseMapView';

interface MapResponse {
  warehouse: { id: string; code: string; name: string; widthM: number; lengthM: number };
  publishedVersion: { versionNo: number; elements: MapElement[] } | null;
  bays: MapBay[];
  locations: MapLocation[];
}

interface ProductOpt {
  id: string;
  itemCode: string;
  description: string;
  cartonsPerPallet: number;
}

interface ContainerOpt {
  id: string;
  contNo: string;
  countryIso2: string;
  country: { name: string };
}

interface ExistingPalletRow {
  id: string;
  lpn: string;
  fgPalletNo: string | null;
  totalCartons: number;
  isMixed: boolean;
  location?: { id: string; code: string; warehouse?: { code: string; name: string } } | null;
  lines: Array<{
    id: string;
    qtyCartons: number;
    product: { itemCode: string; description: string };
    containerOrder?: { contNo: string; countryIso2: string } | null;
  }>;
}

interface AllocationReceiptItem {
  palletId: string;
  lpn: string;
  fromCode: string;
  toLocationId: string;
  toCode: string;
  totalCartons: number;
}

export const InstantAllocationPage: React.FC = () => {
  const { warehouses, activeWarehouseId, setActiveWarehouseId, refreshWarehouses, user, toast } =
    useApp();
  const navigate = useNavigate();
  const canCreateArea = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR';

  // Step 1: Target Warehouse & Area
  const [targetWarehouseId, setTargetWarehouseId] = useState(activeWarehouseId);
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [selectedAreaKey, setSelectedAreaKey] = useState<string>('');
  const [pickedSlotIds, setPickedSlotIds] = useState<string[]>([]);

  // Inline "Create New Instant Area / Building" panel
  const [showNewArea, setShowNewArea] = useState(false);
  const [newAreaMode, setNewAreaMode] = useState<'BLOCK_IN_WAREHOUSE' | 'NEW_WAREHOUSE'>(
    'BLOCK_IN_WAREHOUSE',
  );
  const [newWhCode, setNewWhCode] = useState('EXT1');
  const [newWhName, setNewWhName] = useState('Temporary Annex 3');
  const [newBayCount, setNewBayCount] = useState(1);
  const [areaName, setAreaName] = useState('Temp Overflow Area');
  const [areaPrefix, setAreaPrefix] = useState('TMP');
  const [areaType, setAreaType] = useState<'OVERFLOW' | 'FLOOR_BLOCK' | 'RACK' | 'STAGING' | 'QUARANTINE'>('OVERFLOW');
  const [areaRows, setAreaRows] = useState(3);
  const [areaCols, setAreaCols] = useState(5);
  const [areaLevels, setAreaLevels] = useState(1);
  const [areaCountry, setAreaCountry] = useState('');
  const [creatingArea, setCreatingArea] = useState(false);

  // Step 2: Stock Allocation Mode (New Incoming vs Move Existing)
  const [allocMode, setAllocMode] = useState<'NEW_PALLET' | 'EXISTING_PALLETS'>('NEW_PALLET');
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [containers, setContainers] = useState<ContainerOpt[]>([]);

  // New Incoming Pallet form
  const [productId, setProductId] = useState('');
  const [containerOrderId, setContainerOrderId] = useState('');
  const [jobNo, setJobNo] = useState('48');
  const [fgPalletNo, setFgPalletNo] = useState('');
  const [qtyCartons, setQtyCartons] = useState(98);
  const [lotCode, setLotCode] = useState('PL32425-3');
  const [bestBefore, setBestBefore] = useState('2028-10-10');
  const [reason, setReason] = useState('');

  // Existing Pallets search & multi-select (across ALL warehouses!)
  const [palletQuery, setPalletQuery] = useState('');
  const [existingPallets, setExistingPallets] = useState<ExistingPalletRow[]>([]);
  const [selectedPalletIds, setSelectedPalletIds] = useState<string[]>([]);

  const [allocating, setAllocating] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<AllocationReceiptItem[]>([]);

  useEffect(() => {
    if (!targetWarehouseId && activeWarehouseId) {
      setTargetWarehouseId(activeWarehouseId);
    }
  }, [activeWarehouseId, targetWarehouseId]);

  const loadTargetMap = useCallback(async () => {
    if (!targetWarehouseId) return;
    try {
      const mRes = await apiRequest<MapResponse>(`/warehouses/${targetWarehouseId}/map`);
      setMapData(mRes);
      const storageEls = (mRes.publishedVersion?.elements ?? []).filter((e) => e.isStorage);
      setSelectedAreaKey((cur) => {
        if (cur && storageEls.some((e) => e.stableKey === cur)) return cur;
        // Prefer an Overflow block by default if available, otherwise first storage block
        const ov = storageEls.find((e) => e.type === 'OVERFLOW');
        return ov?.stableKey ?? storageEls[0]?.stableKey ?? '';
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load target warehouse map', 'error');
    }
  }, [targetWarehouseId, toast]);

  const loadMasters = useCallback(async () => {
    try {
      const [pRes, cRes] = await Promise.all([
        apiRequest<{ products: ProductOpt[] }>('/products'),
        apiRequest<{ containers: ContainerOpt[] }>('/containers'),
      ]);
      setProducts(pRes.products);
      setContainers(cRes.containers);
      if (pRes.products[0] && !productId) setProductId(pRes.products[0].id);
      if (cRes.containers[0] && !containerOrderId) setContainerOrderId(cRes.containers[0].id);
    } catch {
      // ignore
    }
  }, [productId, containerOrderId]);

  const loadExistingPallets = useCallback(async () => {
    try {
      const qs = palletQuery.trim() ? `?q=${encodeURIComponent(palletQuery.trim())}` : '';
      const res = await apiRequest<{ pallets: ExistingPalletRow[] }>(`/stock${qs}`);
      setExistingPallets(res.pallets);
    } catch {
      // ignore
    }
  }, [palletQuery]);

  useEffect(() => {
    void loadTargetMap();
  }, [loadTargetMap]);

  useEffect(() => {
    void loadMasters();
  }, [loadMasters]);

  useEffect(() => {
    const t = setTimeout(() => void loadExistingPallets(), 160);
    return () => clearTimeout(t);
  }, [loadExistingPallets]);

  const storageAreas = useMemo(() => {
    const els = (mapData?.publishedVersion?.elements ?? []).filter((e) => e.isStorage);
    return els.map((el) => {
      const slots = (mapData?.locations ?? []).filter(
        (l) => l.elementStableKey === el.stableKey && l.status === 'ACTIVE',
      );
      const free = slots.filter((l) => l.pallets.length === 0).length;
      return { ...el, totalSlots: slots.length, freeSlots: free };
    });
  }, [mapData]);

  const freeSlotsInSelectedArea = useMemo(
    () =>
      (mapData?.locations ?? []).filter(
        (l) =>
          (!selectedAreaKey || l.elementStableKey === selectedAreaKey) &&
          l.status === 'ACTIVE' &&
          l.pallets.length === 0,
      ),
    [mapData, selectedAreaKey],
  );

  const highlightedSlotSet = useMemo(() => new Set(pickedSlotIds), [pickedSlotIds]);

  const handleClickMapSlot = (loc: MapLocation) => {
    if (loc.status !== 'ACTIVE' || loc.pallets.length > 0) {
      toast(`Slot ${loc.code} is already occupied or blocked — tap a green slot`, 'error');
      return;
    }
    if (allocMode === 'NEW_PALLET') {
      setPickedSlotIds([loc.id]);
    } else {
      setPickedSlotIds((prev) =>
        prev.includes(loc.id) ? prev.filter((id) => id !== loc.id) : [...prev, loc.id],
      );
    }
  };

  const handleCreateInstantArea = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingArea(true);
    try {
      const res = await apiRequest<{
        warehouse: { id: string; code: string; name: string };
        elementStableKey: string;
        slotsCreated: number;
      }>('/areas/instant', {
        method: 'POST',
        body: JSON.stringify({
          mode: newAreaMode,
          warehouseId: newAreaMode === 'BLOCK_IN_WAREHOUSE' ? targetWarehouseId : undefined,
          warehouseCode: newAreaMode === 'NEW_WAREHOUSE' ? newWhCode : undefined,
          warehouseName: newAreaMode === 'NEW_WAREHOUSE' ? newWhName : undefined,
          bayCount: newAreaMode === 'NEW_WAREHOUSE' ? Number(newBayCount) : 1,
          areaName,
          prefix: areaPrefix.toUpperCase(),
          areaType,
          rows: Number(areaRows),
          cols: Number(areaCols),
          levels: Number(areaLevels),
          countryIso2: areaCountry || null,
        }),
      });

      await refreshWarehouses();
      setTargetWarehouseId(res.warehouse.id);
      setSelectedAreaKey(res.elementStableKey);
      setPickedSlotIds([]);
      setShowNewArea(false);
      toast(
        `Created "${areaName}" with ${res.slotsCreated} ready pallet slots in ${res.warehouse.code}!`,
        'success',
      );
      // Reload map for newly updated/created warehouse
      const mRes = await apiRequest<MapResponse>(`/warehouses/${res.warehouse.id}/map`);
      setMapData(mRes);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create instant area', 'error');
    } finally {
      setCreatingArea(false);
    }
  };

  const toggleSelectPallet = (id: string) => {
    setSelectedPalletIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleAllocateNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetWarehouseId) return;
    setAllocating(true);
    try {
      if (allocMode === 'NEW_PALLET') {
        const res = await apiRequest<{ allocations: AllocationReceiptItem[] }>(
          '/allocation/instant',
          {
            method: 'POST',
            body: JSON.stringify({
              mode: 'NEW_PALLET',
              targetWarehouseId,
              targetElementKey: selectedAreaKey || undefined,
              targetLocationId: pickedSlotIds[0] || undefined,
              fgPalletNo: fgPalletNo.trim() || null,
              reason: reason.trim() || undefined,
              lines: [
                {
                  productId,
                  containerOrderId: containerOrderId || null,
                  jobNo: jobNo.trim() || null,
                  lotCode: lotCode.trim() || null,
                  bestBefore: bestBefore || null,
                  qtyCartons: Number(qtyCartons),
                },
              ],
            }),
          },
        );
        setLastReceipt(res.allocations);
        setPickedSlotIds([]);
        setFgPalletNo('');
        toast(
          `Allocated ${res.allocations[0].lpn} → ${res.allocations[0].toCode} (${res.allocations[0].totalCartons} ctns)!`,
          'success',
        );
      } else {
        if (selectedPalletIds.length === 0) {
          toast('Select at least one existing pallet to allocate', 'error');
          setAllocating(false);
          return;
        }
        const res = await apiRequest<{ allocations: AllocationReceiptItem[] }>(
          '/allocation/instant',
          {
            method: 'POST',
            body: JSON.stringify({
              mode: 'EXISTING_PALLETS',
              targetWarehouseId,
              targetElementKey: selectedAreaKey || undefined,
              targetLocationIds: pickedSlotIds.length > 0 ? pickedSlotIds : undefined,
              palletIds: selectedPalletIds,
              reason: reason.trim() || undefined,
            }),
          },
        );
        setLastReceipt(res.allocations);
        setSelectedPalletIds([]);
        setPickedSlotIds([]);
        toast(
          `Moved & allocated ${res.allocations.length} pallet(s) into ${mapData?.warehouse.code ?? 'target area'}!`,
          'success',
        );
      }

      await Promise.all([loadTargetMap(), loadExistingPallets()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Allocation failed', 'error');
    } finally {
      setAllocating(false);
    }
  };

  const previewAutoSlotCode =
    pickedSlotIds.length > 0
      ? mapData?.locations.find((l) => l.id === pickedSlotIds[0])?.code ?? 'Selected'
      : freeSlotsInSelectedArea[0]?.code ?? 'No free slots';

  return (
    <main className="page-content">
      {/* Page Header */}
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Instant Stock Allocation</h1>
          <p className="page-subtitle">
            Store new pallets or move existing stock into any different area — or define a new
            row × column grid area on the spot
          </p>
        </div>
        {canCreateArea && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowNewArea((v) => !v)}
          >
            <Plus size={16} />
            <span>{showNewArea ? 'Close Area Creator' : 'New Instant Area / Store'}</span>
          </button>
        )}
      </div>

      {/* Inline Instant Area / New External Warehouse Creator */}
      {showNewArea && (
        <form
          onSubmit={handleCreateInstantArea}
          className="card stack"
          style={{ borderColor: 'var(--color-brand-primary)', background: 'var(--color-brand-soft)' }}
        >
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row">
              <Sparkles size={18} color="var(--color-brand-primary)" />
              <h2 className="section-title">Create New Grid Area Instantly (No Draft Delay)</h2>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={newAreaMode === 'BLOCK_IN_WAREHOUSE' ? 'active' : ''}
                onClick={() => setNewAreaMode('BLOCK_IN_WAREHOUSE')}
              >
                <Grid size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                New Area in {mapData?.warehouse.code ?? 'Store'}
              </button>
              <button
                type="button"
                className={newAreaMode === 'NEW_WAREHOUSE' ? 'active' : ''}
                onClick={() => setNewAreaMode('NEW_WAREHOUSE')}
              >
                <Building2 size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                Brand-New External Store / Building
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 12,
            }}
          >
            {newAreaMode === 'NEW_WAREHOUSE' && (
              <>
                <div className="field">
                  <label>New Store Code</label>
                  <input
                    className="input mono-code"
                    value={newWhCode}
                    onChange={(e) => setNewWhCode(e.target.value.toUpperCase())}
                    placeholder="EXT1"
                    required
                  />
                </div>
                <div className="field">
                  <label>New Store / Building Name</label>
                  <input
                    className="input"
                    value={newWhName}
                    onChange={(e) => setNewWhName(e.target.value)}
                    placeholder="Temporary Annex 3"
                    required
                  />
                </div>
                <div className="field">
                  <label>Unified Bays (In/Out)</label>
                  <input
                    type="number"
                    min="0"
                    max="12"
                    className="input"
                    value={newBayCount}
                    onChange={(e) => setNewBayCount(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
              </>
            )}

            <div className="field">
              <label>Grid Area Name</label>
              <input
                className="input"
                value={areaName}
                onChange={(e) => setAreaName(e.target.value)}
                placeholder="Temp Overflow Tent"
                required
              />
            </div>
            <div className="field">
              <label>Slot Code Prefix</label>
              <input
                className="input mono-code"
                value={areaPrefix}
                onChange={(e) => setAreaPrefix(e.target.value.toUpperCase())}
                placeholder="TMP"
                required
              />
            </div>
            <div className="field">
              <label>Area Type</label>
              <select
                className="select"
                value={areaType}
                onChange={(e) => setAreaType(e.target.value as typeof areaType)}
              >
                <option value="OVERFLOW">Overflow / Temporary</option>
                <option value="FLOOR_BLOCK">Floor Block</option>
                <option value="RACK">Rack</option>
                <option value="STAGING">Staging Lane</option>
                <option value="QUARANTINE">Quarantine</option>
              </select>
            </div>
            <div className="field">
              <label>Rows</label>
              <input
                type="number"
                min="1"
                max="30"
                className="input"
                value={areaRows}
                onChange={(e) => setAreaRows(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label>Columns</label>
              <input
                type="number"
                min="1"
                max="30"
                className="input"
                value={areaCols}
                onChange={(e) => setAreaCols(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label>Stack Levels</label>
              <input
                type="number"
                min="1"
                max="6"
                className="input"
                value={areaLevels}
                onChange={(e) => setAreaLevels(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label>Country Zone (Optional)</label>
              <select
                className="select"
                value={areaCountry}
                onChange={(e) => setAreaCountry(e.target.value)}
              >
                <option value="">Any / General</option>
                <option value="RU">RU — Russia</option>
                <option value="US">US — USA</option>
                <option value="DE">DE — Germany</option>
                <option value="PL">PL — Poland</option>
              </select>
            </div>
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <span className="badge badge-success" style={{ padding: '7px 12px' }}>
              Generates {areaRows * areaCols * areaLevels} live slots:{' '}
              <strong className="mono-code">
                {areaPrefix}-01-01 → {areaPrefix}-{String(areaRows).padStart(2, '0')}-
                {String(areaCols).padStart(2, '0')}
                {areaLevels > 1 ? `-${areaLevels}` : ''}
              </strong>
            </span>
            <div className="row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowNewArea(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={creatingArea}>
                <CheckCircle2 size={16} />
                <span>{creatingArea ? 'Creating Area...' : 'Create & Publish Grid Now'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Instant Receipt Banner */}
      {lastReceipt.length > 0 && (
        <div
          className="card card-compact row-between"
          style={{
            background: 'var(--color-success-soft)',
            borderColor: 'var(--color-success-border)',
            flexWrap: 'wrap',
          }}
        >
          <div className="stack-sm" style={{ gap: 4 }}>
            <div className="row" style={{ gap: 8 }}>
              <CheckCircle2 size={18} color="var(--color-success-dark)" />
              <strong style={{ color: 'var(--color-success-dark)' }}>
                Allocated {lastReceipt.length} pallet{lastReceipt.length === 1 ? '' : 's'} live!
              </strong>
            </div>
            <div className="row-wrap">
              {lastReceipt.map((r) => (
                <span key={r.palletId} className="badge badge-neutral mono-code">
                  {r.lpn}: {r.fromCode} → {r.toCode} ({r.totalCartons} ctns)
                </span>
              ))}
            </div>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setActiveWarehouseId(targetWarehouseId);
                navigate('/find');
              }}
            >
              <MapPin size={14} />
              <span>View in Find Stock</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setLastReceipt([])}
              aria-label="Dismiss receipt"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Allocation Workspace */}
      <section className="dashboard-split">
        {/* LEFT: Step 1 — Destination Warehouse, Area & Live Slot Grid */}
        <div className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 className="section-title">1. Target Warehouse & Area Grid</h2>
            <select
              className="select"
              style={{ width: 'auto', minWidth: 230, fontWeight: 600 }}
              value={targetWarehouseId}
              onChange={(e) => {
                setTargetWarehouseId(e.target.value);
                setSelectedAreaKey('');
                setPickedSlotIds([]);
              }}
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>

          {/* Storage Area Selector Chips */}
          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${selectedAreaKey === '' ? 'active' : ''}`}
              onClick={() => {
                setSelectedAreaKey('');
                setPickedSlotIds([]);
              }}
            >
              All Areas ({mapData?.locations.filter((l) => l.status === 'ACTIVE' && l.pallets.length === 0).length ?? 0}{' '}
              free)
            </button>
            {storageAreas.map((area) => (
              <button
                key={area.stableKey}
                type="button"
                className={`chip ${selectedAreaKey === area.stableKey ? 'active' : ''}`}
                onClick={() => {
                  setSelectedAreaKey(area.stableKey);
                  setPickedSlotIds([]);
                }}
              >
                <span>{area.name}</span>
                <span className="badge badge-success" style={{ padding: '1px 6px' }}>
                  {area.freeSlots} free
                </span>
              </button>
            ))}
          </div>

          <div className="row-between">
            <span className="text-xs text-muted">
              Click any <strong>green</strong> slot to lock a specific target, or leave unselected
              for automatic sequential slot assignment.
            </span>
            {pickedSlotIds.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPickedSlotIds([])}
              >
                Clear Selected ({pickedSlotIds.length})
              </button>
            )}
          </div>

          {mapData?.publishedVersion ? (
            <WarehouseMapView
              widthM={mapData.warehouse.widthM}
              lengthM={mapData.warehouse.lengthM}
              elements={mapData.publishedVersion.elements}
              bays={mapData.bays}
              locations={mapData.locations}
              colorMode="OCCUPANCY"
              highlightedLocationIds={highlightedSlotSet}
              selectedLocationId={pickedSlotIds[0] ?? null}
              filterElementKey={selectedAreaKey || undefined}
              onSelectLocation={handleClickMapSlot}
            />
          ) : (
            <div className="text-muted">
              This store has no published layout yet. Click <strong>New Instant Area</strong> above
              to generate a grid right away.
            </div>
          )}

          <div className="map-legend">
            <span>
              <i className="legend-swatch" style={{ background: '#DCFCE7', border: '1px solid #86EFAC' }} />
              Free ({freeSlotsInSelectedArea.length})
            </span>
            <span>
              <i className="legend-swatch" style={{ background: '#FCA5A5', border: '1px solid #DC2626' }} />
              Occupied
            </span>
            <span>
              <i className="legend-swatch" style={{ background: '#2563EB' }} />
              Selected Target ({pickedSlotIds.length})
            </span>
            <span>
              <i className="legend-swatch" style={{ background: '#475569' }} />
              Blocked
            </span>
          </div>
        </div>

        {/* RIGHT: Step 2 — Choose Stock & Allocate Instantly */}
        <form onSubmit={handleAllocateNow} className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 className="section-title">2. Stock to Allocate</h2>
            <div className="segmented">
              <button
                type="button"
                className={allocMode === 'NEW_PALLET' ? 'active' : ''}
                onClick={() => {
                  setAllocMode('NEW_PALLET');
                  setPickedSlotIds((p) => p.slice(0, 1));
                }}
              >
                New Incoming
              </button>
              <button
                type="button"
                className={allocMode === 'EXISTING_PALLETS' ? 'active' : ''}
                onClick={() => setAllocMode('EXISTING_PALLETS')}
              >
                Move Existing
              </button>
            </div>
          </div>

          {allocMode === 'NEW_PALLET' ? (
            <div className="stack-sm" style={{ gap: 12 }}>
              <div className="field">
                <label>Product (SKU)</label>
                <select
                  className="select"
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    const p = products.find((x) => x.id === e.target.value);
                    if (p) setQtyCartons(p.cartonsPerPallet || 80);
                  }}
                  required
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.itemCode} — {p.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Client Container#</label>
                  <select
                    className="select mono-code"
                    value={containerOrderId}
                    onChange={(e) => setContainerOrderId(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {containers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contNo} ({c.country.name})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Job #</label>
                  <input
                    className="input mono-code"
                    value={jobNo}
                    onChange={(e) => setJobNo(e.target.value)}
                  />
                </div>
              </div>

              <div className="stepper" style={{ padding: '4px 0' }}>
                <button
                  type="button"
                  className="stepper-btn"
                  style={{ width: 52, height: 52 }}
                  onClick={() => setQtyCartons((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <div className="stepper-readout">
                  <input
                    type="number"
                    className="stepper-number"
                    style={{ fontSize: '2rem' }}
                    value={qtyCartons}
                    onChange={(e) => setQtyCartons(Math.max(1, Number(e.target.value) || 1))}
                  />
                  <div className="text-xs text-muted">Cartons</div>
                </div>
                <button
                  type="button"
                  className="stepper-btn"
                  style={{ width: 52, height: 52 }}
                  onClick={() => setQtyCartons((q) => q + 1)}
                >
                  +
                </button>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>FG Pallet # (Optional)</label>
                  <input
                    className="input mono-code"
                    placeholder="e.g. 68210"
                    value={fgPalletNo}
                    onChange={(e) => setFgPalletNo(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Best Before</label>
                  <input
                    type="date"
                    className="input"
                    value={bestBefore}
                    onChange={(e) => setBestBefore(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label>Lot Code & Allocation Note</label>
                <div className="grid-2">
                  <input
                    className="input mono-code"
                    placeholder="PL32425-3"
                    value={lotCode}
                    onChange={(e) => setLotCode(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Reason (e.g. FG1 full)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>
              </div>

              <div className="list-item-row" style={{ background: 'var(--color-bg-canvas)' }}>
                <span className="text-xs text-muted">Assigned Target Slot</span>
                <strong className="mono-code" style={{ color: 'var(--color-brand-primary)' }}>
                  {mapData?.warehouse.code} · {previewAutoSlotCode}
                </strong>
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-touch"
                disabled={allocating || freeSlotsInSelectedArea.length === 0}
              >
                <PackagePlus size={18} />
                <span>
                  {allocating ? 'Allocating...' : `Allocate Pallet → ${previewAutoSlotCode}`}
                </span>
              </button>
            </div>
          ) : (
            <div className="stack-sm" style={{ gap: 12 }}>
              <div className="search-box" style={{ maxWidth: 'none' }}>
                <Search size={16} className="search-icon" />
                <input
                  className="input"
                  placeholder="Filter pallets from ANY store (RU16-19-26, 72881, B-04...)"
                  value={palletQuery}
                  onChange={(e) => setPalletQuery(e.target.value)}
                />
              </div>

              <div className="stack-sm" style={{ maxHeight: 310, overflowY: 'auto' }}>
                {existingPallets.map((p) => {
                  const checked = selectedPalletIds.includes(p.id);
                  const assignedIdx = selectedPalletIds.indexOf(p.id);
                  const mappedSlotCode =
                    checked && assignedIdx >= 0
                      ? (pickedSlotIds[assignedIdx]
                          ? mapData?.locations.find((l) => l.id === pickedSlotIds[assignedIdx])
                              ?.code
                          : freeSlotsInSelectedArea[assignedIdx]?.code) ?? 'Need slot'
                      : null;

                  return (
                    <label
                      key={p.id}
                      className="list-item-row"
                      style={{
                        cursor: 'pointer',
                        borderColor: checked ? 'var(--color-brand-primary)' : undefined,
                        background: checked ? 'var(--color-brand-soft)' : undefined,
                      }}
                    >
                      <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectPallet(p.id)}
                          style={{ marginTop: 3 }}
                        />
                        <div className="stack-sm" style={{ gap: 2 }}>
                          <div className="row" style={{ gap: 6 }}>
                            <strong className="mono-code">{p.lpn}</strong>
                            <span className="badge badge-neutral mono-code">
                              {p.location?.warehouse?.code ?? ''} {p.location?.code ?? 'Unassigned'}
                            </span>
                            <span className="text-xs tnum" style={{ fontWeight: 700 }}>
                              {p.totalCartons} ctns
                            </span>
                          </div>
                          <div className="text-xs text-muted">
                            {p.lines[0]?.containerOrder?.contNo ?? '—'} ·{' '}
                            {p.lines[0]?.product.itemCode} {p.lines[0]?.product.description}
                          </div>
                        </div>
                      </div>

                      {mappedSlotCode && (
                        <span className="badge badge-brand mono-code">
                          <ArrowRight size={11} /> {mappedSlotCode}
                        </span>
                      )}
                    </label>
                  );
                })}
                {existingPallets.length === 0 && (
                  <p className="text-muted">No pallets match your search.</p>
                )}
              </div>

              <div className="field">
                <label>Relocation Reason (Optional)</label>
                <input
                  className="input"
                  placeholder="e.g. Moving Russian overflow stock to Annex"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-touch"
                disabled={
                  allocating ||
                  selectedPalletIds.length === 0 ||
                  freeSlotsInSelectedArea.length < selectedPalletIds.length
                }
              >
                <ArrowRight size={18} />
                <span>
                  {allocating
                    ? 'Moving Pallets...'
                    : `Allocate ${selectedPalletIds.length} Pallet${selectedPalletIds.length === 1 ? '' : 's'} Into Area`}
                </span>
              </button>
            </div>
          )}
        </form>
      </section>
    </main>
  );
};
