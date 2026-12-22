import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  FileText,
  Move,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playScanFeedback } from '../../lib/feedback';
import { enqueueOfflineEntry, flushOfflineQueue, getOfflineQueue } from '../../lib/offlineQueue';
import { useApp } from '../../store/AppContext';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import {
  WarehouseMapView,
  type MapBay,
  type MapElement,
  type MapLocation,
} from '../../components/WarehouseMapView';

type MobileStep = 'HOME' | 'PICK_SLOT' | 'SCAN' | 'CONFIRM';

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

interface DraftLine {
  key: string;
  productId: string;
  containerOrderId: string;
  jobNo: string;
  lotCode: string;
  bestBefore: string;
  qtyCartons: number;
}

interface MapResponse {
  warehouse: { id: string; widthM: number; lengthM: number; name: string };
  publishedVersion: { versionNo: number; elements: MapElement[] } | null;
  bays: MapBay[];
  locations: MapLocation[];
}

const SAMPLE_FG_LABEL = `Finish Good Product Identification Label      QA/DOC/025
Date : 2026-12-02
Time : 18:52
Pallet No : 68199
Cont#        Job#   Product     Qty
RU16-19-26   48     72881       98`;

export const MobileCounterPage: React.FC = () => {
  const { user, activeWarehouseId, warehouses, online, toast } = useApp();
  const navigate = useNavigate();
  const activeWh = warehouses.find((w) => w.id === activeWarehouseId);

  const [step, setStep] = useState<MobileStep>('HOME');
  const [sessionId, setSessionId] = useState('');
  const [sessionPct, setSessionPct] = useState(0);
  const [mapData, setMapData] = useState<MapResponse | null>(null);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [containers, setContainers] = useState<ContainerOpt[]>([]);

  // Slot selection (No location scanning!)
  const [pickerMode, setPickerMode] = useState<'MAP' | 'QUICK'>('MAP');
  const [selectedBlockKey, setSelectedBlockKey] = useState('');
  const [selectedLocId, setSelectedLocId] = useState('');

  // Scan & OCR state
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [ocrText, setOcrText] = useState(SAMPLE_FG_LABEL);
  const [lpn, setLpn] = useState('');
  const [fgPalletNo, setFgPalletNo] = useState('');
  const [scanSource, setScanSource] = useState<'SCAN' | 'OCR' | 'MANUAL'>('SCAN');
  const [rawScans, setRawScans] = useState<string[]>([]);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [queuedCount, setQueuedCount] = useState(() => getOfflineQueue().length);

  const loadFloorData = useCallback(async () => {
    if (!activeWarehouseId) return;
    try {
      const [sessRes, pRes, cRes] = await Promise.all([
        apiRequest<{ sessions: Array<{ id: string; status: string }> }>(
          `/count-sessions?warehouseId=${activeWarehouseId}`,
        ),
        apiRequest<{ products: ProductOpt[] }>('/products'),
        apiRequest<{ containers: ContainerOpt[] }>('/containers'),
      ]);
      const active = sessRes.sessions.find((s) => s.status === 'ACTIVE') ?? sessRes.sessions[0];
      const sid = active?.id ?? '';
      setSessionId(sid);
      setProducts(pRes.products);
      setContainers(cRes.containers);

      const mRes = await apiRequest<MapResponse>(
        `/warehouses/${activeWarehouseId}/map${sid ? `?sessionId=${sid}` : ''}`,
      );
      setMapData(mRes);

      if (sid) {
        const sum = await apiRequest<{ kpis: { progressPct: number } }>(
          `/count-sessions/${sid}/summary`,
        );
        setSessionPct(sum.kpis.progressPct);
      }

      const blocks = (mRes.publishedVersion?.elements ?? []).filter(
        (e) => e.isStorage && (e.type === 'FLOOR_BLOCK' || e.type === 'RACK' || e.type === 'OVERFLOW'),
      );
      if (blocks[0] && !selectedBlockKey) {
        setSelectedBlockKey(blocks[0].stableKey);
      }
    } catch {
      // Offline resilient
    }
  }, [activeWarehouseId, selectedBlockKey]);

  useEffect(() => {
    void loadFloorData();
  }, [loadFloorData]);

  // Auto-flush offline queue when connection returns
  useEffect(() => {
    if (!online) return;
    void flushOfflineQueue().then((res) => {
      setQueuedCount(res.remaining);
      if (res.synced > 0) {
        toast(`Synced ${res.synced} offline count entr${res.synced === 1 ? 'y' : 'ies'}!`, 'success');
        void loadFloorData();
      }
    });
  }, [online, toast, loadFloorData]);

  const storageBlocks = useMemo(
    () =>
      (mapData?.publishedVersion?.elements ?? []).filter(
        (e) => e.isStorage && (e.type === 'FLOOR_BLOCK' || e.type === 'RACK' || e.type === 'OVERFLOW'),
      ),
    [mapData],
  );

  const blockLocations = useMemo(
    () =>
      (mapData?.locations ?? []).filter(
        (l) => l.elementStableKey === selectedBlockKey && l.status === 'ACTIVE',
      ),
    [mapData, selectedBlockKey],
  );

  const selectedLocation = useMemo(
    () => (mapData?.locations ?? []).find((l) => l.id === selectedLocId) ?? blockLocations[0] ?? null,
    [mapData, selectedLocId, blockLocations],
  );

  const nextLocation = useMemo(() => {
    if (!selectedLocation) return null;
    const idx = blockLocations.findIndex((l) => l.id === selectedLocation.id);
    return idx >= 0 && idx + 1 < blockLocations.length ? blockLocations[idx + 1] : null;
  }, [blockLocations, selectedLocation]);

  const startCountingSlot = async (loc: MapLocation) => {
    setSelectedLocId(loc.id);
    setLpn('');
    setFgPalletNo('');
    setRawScans([]);
    setLines([]);
    if (sessionId) {
      try {
        await apiRequest(`/count-sessions/${sessionId}/locations/${loc.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: 'IN_PROGRESS' }),
        });
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Slot locked by another counter', 'error');
        return;
      }
    }
    setStep('SCAN');
  };

  const handleMarkEmpty = async () => {
    if (!sessionId || !selectedLocation) return;
    try {
      await apiRequest(`/count-sessions/${sessionId}/locations/${selectedLocation.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'EMPTY' }),
      });
      toast(`Marked ${selectedLocation.code} as EMPTY`, 'success');
      if (nextLocation) setSelectedLocId(nextLocation.id);
      void loadFloorData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update slot', 'error');
    }
  };

  const handleBarcodeDetected = async (code: string) => {
    setRawScans((prev) => [...prev, code]);
    try {
      const res = await apiRequest<{
        type: string;
        data: Record<string, unknown> | null;
      }>('/scan/resolve', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });

      if (res.type === 'PRODUCT' && res.data) {
        const prod = res.data as unknown as ProductOpt;
        setScanSource('SCAN');
        setLines((prev) => [
          ...prev,
          {
            key: `l-${Date.now()}`,
            productId: prod.id,
            containerOrderId: containers[0]?.id ?? '',
            jobNo: '48',
            lotCode: 'PL32425-3',
            bestBefore: '2028-10-10',
            qtyCartons: prod.cartonsPerPallet || 80,
          },
        ]);
        toast(`Product detected: ${prod.itemCode} · ${prod.description}`, 'success');
        setStep('CONFIRM');
        return;
      }

      if (res.type === 'FG_QR' && res.data) {
        const d = res.data as {
          parsed: { palletNo?: string; jobNo?: string; qty?: number };
          product?: ProductOpt | null;
          container?: ContainerOpt | null;
        };
        setScanSource('SCAN');
        if (d.parsed.palletNo) setFgPalletNo(d.parsed.palletNo);
        setLines([
          {
            key: `l-${Date.now()}`,
            productId: d.product?.id ?? products[0]?.id ?? '',
            containerOrderId: d.container?.id ?? containers[0]?.id ?? '',
            jobNo: d.parsed.jobNo ?? '',
            lotCode: 'PL32425-3',
            bestBefore: '2028-10-10',
            qtyCartons: d.parsed.qty ?? 98,
          },
        ]);
        toast(`Finish Good QR parsed! Pallet #${d.parsed.palletNo ?? ''}`, 'success');
        setStep('CONFIRM');
        return;
      }

      if (res.type === 'PALLET' && res.data) {
        const pal = res.data as { lpn: string; fgPalletNo?: string };
        setLpn(pal.lpn);
        if (pal.fgPalletNo) setFgPalletNo(pal.fgPalletNo);
        toast(`Loaded existing LPN ${pal.lpn}`, 'success');
        return;
      }

      playScanFeedback('error');
      toast(`Unknown barcode "${code}" — pick product manually`, 'error');
    } catch {
      toast('Scan lookup failed — continue manually', 'error');
    }
  };

  const handleParseOcr = async () => {
    try {
      const res = await apiRequest<{
        fields: { palletNo: string | null; jobNo: string | null; qty: number | null; confidence: number };
        matchedProduct: ProductOpt | null;
        matchedContainer: ContainerOpt | null;
        duplicateWarning: { palletLpn: string; locationCode: string } | null;
      }>('/ocr/fg-label', {
        method: 'POST',
        body: JSON.stringify({ rawText: ocrText }),
      });

      setScanSource('OCR');
      if (res.fields.palletNo) setFgPalletNo(res.fields.palletNo);
      setLines([
        {
          key: `ocr-${Date.now()}`,
          productId: res.matchedProduct?.id ?? products[0]?.id ?? '',
          containerOrderId: res.matchedContainer?.id ?? containers[0]?.id ?? '',
          jobNo: res.fields.jobNo ?? '',
          lotCode: 'PL32425-3',
          bestBefore: '2028-10-10',
          qtyCartons: res.fields.qty ?? 98,
        },
      ]);
      setShowOcrModal(false);
      if (res.duplicateWarning) {
        toast(
          `Warning: FG #${res.fields.palletNo} already exists at ${res.duplicateWarning.locationCode}`,
          'error',
        );
      } else {
        toast(`FG Label parsed (${Math.round(res.fields.confidence * 100)}% confidence)`, 'success');
      }
      setStep('CONFIRM');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'OCR parse failed', 'error');
    }
  };

  const addManualLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `m-${Date.now()}-${prev.length}`,
        productId: products[0]?.id ?? '',
        containerOrderId: containers[0]?.id ?? '',
        jobNo: '48',
        lotCode: '',
        bestBefore: '2028-10-10',
        qtyCartons: 80,
      },
    ]);
    if (step === 'SCAN') {
      setScanSource('MANUAL');
      setStep('CONFIRM');
    }
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleSavePallet = async () => {
    if (!selectedLocation || !sessionId || lines.length === 0) return;
    setSubmitting(true);
    const payload = {
      clientUuid:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `wms-${Date.now()}-${Math.random()}`,
      locationId: selectedLocation.id,
      lpn: lpn.trim() || undefined,
      fgPalletNo: fgPalletNo.trim() || null,
      source: scanSource,
      rawScans,
      ocrConfidence: scanSource === 'OCR' ? 0.96 : null,
      lines: lines.map((l) => ({
        productId: l.productId,
        containerOrderId: l.containerOrderId || null,
        jobNo: l.jobNo || null,
        lotCode: l.lotCode || null,
        bestBefore: l.bestBefore || null,
        qtyCartons: Math.max(1, l.qtyCartons),
      })),
    };

    try {
      if (!online) throw new Error('OFFLINE');
      const res = await apiRequest<{
        pallet: { lpn: string };
        duplicateConflict: { lpn: string; locationCode: string } | null;
      }>(`/count-sessions/${sessionId}/entries`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      playScanFeedback('success');
      toast(
        res.duplicateConflict
          ? `Saved ${res.pallet.lpn} (Flagged: duplicate FG at ${res.duplicateConflict.locationCode})`
          : `Saved ${res.pallet.lpn} to ${selectedLocation.code} — Dashboard updated live!`,
        res.duplicateConflict ? 'error' : 'success',
      );
      if (nextLocation) setSelectedLocId(nextLocation.id);
      await loadFloorData();
      setStep('PICK_SLOT');
    } catch {
      const q = enqueueOfflineEntry({
        sessionId,
        payload,
        queuedAt: new Date().toISOString(),
      });
      setQueuedCount(q.length);
      toast(`Queued offline (${q.length} waiting to sync)`, 'info');
      setStep('PICK_SLOT');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mobile-shell-outer">
      <div className="mobile-device-frame">
        {/* Sticky Mobile Topbar */}
        <header className="mobile-topbar">
          <div className="row" style={{ gap: 10 }}>
            {step !== 'HOME' && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ color: '#FFFFFF' }}
                onClick={() =>
                  setStep(step === 'CONFIRM' ? 'SCAN' : step === 'SCAN' ? 'PICK_SLOT' : 'HOME')
                }
                aria-label="Go back"
              >
                <ArrowLeft size={20} />
              </button>
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {step === 'HOME'
                  ? 'Basilur WMS'
                  : step === 'PICK_SLOT'
                    ? 'Pick Slot on Map'
                    : `Slot ${selectedLocation?.code ?? ''}`}
              </div>
              <div style={{ fontSize: 11, opacity: 0.85 }}>
                {activeWh?.code ?? 'FG1'} · {user?.fullName.split(' ')[0]}
              </div>
            </div>
          </div>

          <span
            className="badge"
            style={{
              background: online ? 'rgba(255,255,255,0.18)' : '#F59E0B',
              color: '#FFFFFF',
            }}
          >
            <span className="pulse-dot" />
            {online ? 'Online' : 'Offline'}
          </span>
        </header>

        {/* Offline Queue Sync Banner */}
        {queuedCount > 0 && (
          <div
            className="row-between"
            style={{
              padding: '8px 14px',
              background: 'var(--color-warning-soft)',
              color: 'var(--color-warning-dark)',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <span>{queuedCount} count entr{queuedCount === 1 ? 'y' : 'ies'} queued offline</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                void flushOfflineQueue().then((r) => {
                  setQueuedCount(r.remaining);
                  if (r.synced > 0) toast(`Synced ${r.synced} entries`, 'success');
                })
              }
            >
              <RefreshCw size={12} /> Sync
            </button>
          </div>
        )}

        {/* Step Indicator Strip (Screens 3 & 4) */}
        {(step === 'SCAN' || step === 'CONFIRM') && (
          <div className="step-strip">
            <span className="step-pill done">1. Slot ✓</span>
            <span>·</span>
            <span className={`step-pill ${step === 'SCAN' ? 'active' : 'done'}`}>
              2. Scan {step === 'CONFIRM' ? '✓' : ''}
            </span>
            <span>·</span>
            <span className={`step-pill ${step === 'CONFIRM' ? 'active' : ''}`}>3. Save</span>
          </div>
        )}

        {/* ── SCREEN 1: FLOOR HOME (4 Huge Glove-Friendly Tiles) ── */}
        {step === 'HOME' && (
          <div className="mobile-body">
            <div className="card card-compact row-between">
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {activeWh?.code ?? 'FG1'} · Full Count Active
                </div>
                <div className="text-xs text-muted">Tap Stock Count to pick a slot & scan</div>
              </div>
              <span className="badge badge-success">{sessionPct}%</span>
            </div>

            <div className="mobile-home-grid">
              <button
                type="button"
                className="mobile-tile primary"
                onClick={() => setStep('PICK_SLOT')}
              >
                <ClipboardCheck size={36} />
                <span className="mobile-tile-title">Stock Count</span>
                <span className="mobile-tile-sub">{sessionPct}% done</span>
              </button>

              <button
                type="button"
                className="mobile-tile"
                onClick={() => navigate('/find')}
              >
                <Search size={34} color="var(--color-info)" />
                <span className="mobile-tile-title">Find Stock</span>
                <span className="mobile-tile-sub text-muted">Locate client goods</span>
              </button>

              <button
                type="button"
                className="mobile-tile"
                onClick={() => navigate('/rearrange')}
              >
                <Move size={34} color="var(--color-warning-dark)" />
                <span className="mobile-tile-title">Move Pallet</span>
                <span className="mobile-tile-sub text-muted">Country zone tasks</span>
              </button>

              <button
                type="button"
                className="mobile-tile"
                onClick={() => navigate('/allocate')}
              >
                <PackagePlus size={34} color="var(--color-brand-primary)" />
                <span className="mobile-tile-title">Putaway</span>
                <span className="mobile-tile-sub text-muted">Instant area allocate</span>
              </button>
            </div>

            <div style={{ marginTop: 'auto', textAlign: 'center' }}>
              <span className="badge badge-neutral">
                No Location Scanning Needed · Visual Floor Map Enabled
              </span>
            </div>
          </div>
        )}

        {/* ── SCREEN 2: VISUAL MAP SLOT PICKER ── */}
        {step === 'PICK_SLOT' && (
          <>
            <div className="mobile-body">
              <div className="row-between">
                <div className="segmented" style={{ width: '100%' }}>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={pickerMode === 'MAP' ? 'active' : ''}
                    onClick={() => setPickerMode('MAP')}
                  >
                    Map View
                  </button>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={pickerMode === 'QUICK' ? 'active' : ''}
                    onClick={() => setPickerMode('QUICK')}
                  >
                    Row / Col Picker
                  </button>
                </div>
              </div>

              {/* Block Selector Pills */}
              <div className="row-wrap">
                {storageBlocks.map((b) => (
                  <button
                    key={b.stableKey}
                    type="button"
                    className={`chip ${selectedBlockKey === b.stableKey ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedBlockKey(b.stableKey);
                      setSelectedLocId('');
                    }}
                  >
                    {b.name}
                  </button>
                ))}
              </div>

              {pickerMode === 'MAP' && mapData?.publishedVersion ? (
                <WarehouseMapView
                  widthM={mapData.warehouse.widthM}
                  lengthM={mapData.warehouse.lengthM}
                  elements={mapData.publishedVersion.elements}
                  bays={mapData.bays}
                  locations={mapData.locations}
                  colorMode="COUNT"
                  selectedLocationId={selectedLocation?.id}
                  filterElementKey={selectedBlockKey}
                  onSelectLocation={(loc) => setSelectedLocId(loc.id)}
                />
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 8,
                  }}
                >
                  {blockLocations.map((loc) => {
                    const isSel = loc.id === selectedLocation?.id;
                    const isDone = loc.countStatus === 'DONE' || loc.countStatus === 'EMPTY';
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        className={`btn btn-sm mono-code ${
                          isSel ? 'btn-primary' : 'btn-secondary'
                        }`}
                        style={{
                          minHeight: 46,
                          background:
                            !isSel && isDone ? 'var(--color-success-soft)' : undefined,
                          borderColor:
                            !isSel && isDone ? 'var(--color-success-border)' : undefined,
                        }}
                        onClick={() => setSelectedLocId(loc.id)}
                      >
                        {loc.code}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Thumb-Zone Bar */}
            <div className="mobile-thumb-bar">
              <div className="row-between">
                <div>
                  <div className="text-xs text-muted">Selected Slot</div>
                  <strong className="mono-code" style={{ fontSize: 18 }}>
                    {selectedLocation?.code ?? 'Select a slot'}
                  </strong>
                </div>
                {selectedLocation && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleMarkEmpty()}
                  >
                    Mark Empty
                  </button>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-touch"
                disabled={!selectedLocation}
                onClick={() => selectedLocation && void startCountingSlot(selectedLocation)}
              >
                COUNT SLOT {selectedLocation?.code ?? ''}
              </button>

              {nextLocation && (
                <button
                  type="button"
                  className="btn btn-secondary btn-touch"
                  onClick={() => setSelectedLocId(nextLocation.id)}
                >
                  <span>Next Slot ({nextLocation.code})</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </>
        )}

        {/* ── SCREEN 3: CAMERA BARCODE SCAN + FINISH GOOD LABEL OCR ── */}
        {step === 'SCAN' && (
          <div className="mobile-body">
            <BarcodeScanner
              onDetected={(c) => void handleBarcodeDetected(c)}
              sampleCodes={[
                { label: '72881 Magic Fruits', code: '14792252956541' },
                { label: '70940 Russian Tin', code: '24792252924851' },
                {
                  label: 'FG QR Sample',
                  code: 'BWMS1|PAL=68195|CONT=RU16-19-26|JOB=48|PRD=70290-01|QTY=98',
                },
              ]}
            />

            <button
              type="button"
              className="btn btn-secondary btn-touch"
              onClick={() => setShowOcrModal(true)}
            >
              <FileText size={18} color="var(--color-brand-primary)" />
              <span>Read FG Label (QA/DOC/025 OCR)</span>
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%' }}
              onClick={addManualLine}
            >
              Enter Manually Without Scanning
            </button>
          </div>
        )}

        {/* ── SCREEN 4: CONFIRM COUNT & SAVE (Thumb-Zone Giant Stepper + Mixed Pallet) ── */}
        {step === 'CONFIRM' && (
          <>
            <div className="mobile-body">
              <div className="card card-compact stack-sm">
                <div className="row-between">
                  <strong className="mono-code">
                    {lpn || 'Auto LPN (New Sticker)'}
                  </strong>
                  <span className="badge badge-success">
                    <Check size={12} /> {scanSource} Verified
                  </span>
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label>Pallet LPN (optional)</label>
                    <input
                      className="input mono-code"
                      placeholder="Auto P-000xxx"
                      value={lpn}
                      onChange={(e) => setLpn(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>FG Pallet #</label>
                    <input
                      className="input mono-code"
                      placeholder="e.g. 68134"
                      value={fgPalletNo}
                      onChange={(e) => setFgPalletNo(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {lines.map((line, idx) => (
                <div key={line.key} className="card card-compact stack-sm">
                  <div className="row-between">
                    <span className="label-sm">
                      {lines.length > 1 ? `Mixed Pallet Line #${idx + 1}` : 'Product & Client'}
                    </span>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => setLines((prev) => prev.filter((x) => x.key !== line.key))}
                      >
                        <Trash2 size={15} color="var(--color-danger)" />
                      </button>
                    )}
                  </div>

                  <div className="field">
                    <label>Product (SKU)</label>
                    <select
                      className="select"
                      value={line.productId}
                      onChange={(e) => updateLine(line.key, { productId: e.target.value })}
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
                        value={line.containerOrderId}
                        onChange={(e) => updateLine(line.key, { containerOrderId: e.target.value })}
                      >
                        {containers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.contNo} ({c.countryIso2})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Job #</label>
                      <input
                        className="input mono-code"
                        value={line.jobNo}
                        onChange={(e) => updateLine(line.key, { jobNo: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* GIANT HCI QUANTITY STEPPER (Fitts's Law) */}
                  <div className="stepper">
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() =>
                        updateLine(line.key, { qtyCartons: Math.max(1, line.qtyCartons - 1) })
                      }
                      aria-label="Decrease cartons"
                    >
                      −
                    </button>
                    <div className="stepper-readout">
                      <input
                        type="number"
                        className="stepper-number"
                        value={line.qtyCartons}
                        onChange={(e) =>
                          updateLine(line.key, {
                            qtyCartons: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                      />
                      <div className="text-xs text-muted">Cartons</div>
                    </div>
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => updateLine(line.key, { qtyCartons: line.qtyCartons + 1 })}
                      aria-label="Increase cartons"
                    >
                      +
                    </button>
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label>Lot Code</label>
                      <input
                        className="input mono-code"
                        placeholder="PL32425-3"
                        value={line.lotCode}
                        onChange={(e) => updateLine(line.key, { lotCode: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Best Before</label>
                      <input
                        type="date"
                        className="input"
                        value={line.bestBefore}
                        onChange={(e) => updateLine(line.key, { bestBefore: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              ))}

              <button type="button" className="btn btn-secondary btn-touch" onClick={addManualLine}>
                <Plus size={18} />
                <span>Add Mixed Product (Same Pallet)</span>
              </button>
            </div>

            <div className="mobile-thumb-bar">
              <button
                type="button"
                className="btn btn-primary btn-touch-lg"
                disabled={submitting || lines.length === 0}
                onClick={() => void handleSavePallet()}
              >
                <Check size={20} />
                <span>
                  {submitting
                    ? 'Saving Live...'
                    : `SAVE PALLET TO ${selectedLocation?.code ?? ''}`}
                </span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Finish Good Label OCR Modal */}
      {showOcrModal && (
        <div className="modal-backdrop" onClick={() => setShowOcrModal(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <h2 className="section-title">Finish Good Label OCR (QA/DOC/025)</h2>
            <p className="text-xs text-muted">
              Paste or edit OCR text captured from the thermal Finish Good pallet sticker. The
              system parses Pallet No, Cont# (Country), Job#, Product, and Qty automatically.
            </p>
            <textarea
              className="textarea mono-code"
              rows={7}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
            />
            <div className="row-between">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowOcrModal(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleParseOcr()}>
                Parse & Pre-Fill Count
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
