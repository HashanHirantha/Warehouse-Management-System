import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Ban,
  Box,
  CheckCircle2,
  Grid,
  Layers,
  Minus,
  Plus,
  Redo2,
  Route,
  Save,
  Square,
  Trash2,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import {
  generateSlotsForElement,
  validateLayoutElements,
  type ElementType,
  type LayoutElementInput,
  type NumberingDirection,
  type WallEdge,
} from '@basilur/shared';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../store/AppContext';

interface ZoneOption {
  id: string;
  code: string;
  name: string;
  color: string;
  countryIso2?: string | null;
}

interface LayoutDraftData {
  id: string;
  versionNo: number;
  status: string;
  revision: number;
  elements: LayoutElementInput[];
}

const CANVAS_SCALE = 24;

const PALETTE_TOOLS: Array<{
  type: ElementType;
  label: string;
  icon: React.ReactNode;
  isStorage: boolean;
  defaultW: number;
  defaultH: number;
}> = [
  { type: 'FLOOR_BLOCK', label: 'Floor Block', icon: <Grid size={17} />, isStorage: true, defaultW: 10, defaultH: 7 },
  { type: 'RACK', label: 'Rack', icon: <Layers size={17} />, isStorage: true, defaultW: 4.5, defaultH: 8 },
  { type: 'DOCK_BAY', label: 'Bay (In / Out)', icon: <ArrowUpDown size={17} />, isStorage: false, defaultW: 5, defaultH: 1.4 },
  { type: 'STAGING', label: 'Staging Area', icon: <Box size={17} />, isStorage: true, defaultW: 6.5, defaultH: 2.5 },
  { type: 'OVERFLOW', label: 'Overflow', icon: <Box size={17} />, isStorage: true, defaultW: 8, defaultH: 4.5 },
  { type: 'QUARANTINE', label: 'Quarantine', icon: <AlertCircle size={17} />, isStorage: true, defaultW: 4.5, defaultH: 4 },
  { type: 'PATH', label: 'Forklift Path', icon: <Route size={17} />, isStorage: false, defaultW: 18, defaultH: 2.2 },
  { type: 'PILLAR', label: 'Pillar', icon: <Square size={17} />, isStorage: false, defaultW: 1.5, defaultH: 1.5 },
  { type: 'RESTRICTED', label: 'No-Go Zone', icon: <Ban size={17} />, isStorage: false, defaultW: 5, defaultH: 3.5 },
];

export const LayoutDesignerPage: React.FC = () => {
  const { activeWarehouseId, warehouses, toast } = useApp();
  const activeWh = warehouses.find((w) => w.id === activeWarehouseId);

  const [draft, setDraft] = useState<LayoutDraftData | null>(null);
  const [elements, setElements] = useState<LayoutElementInput[]>([]);
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [history, setHistory] = useState<LayoutElementInput[][]>([]);
  const [future, setFuture] = useState<LayoutElementInput[][]>([]);
  const [zoom, setZoom] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [validationIssues, setValidationIssues] = useState<
    Array<{ severity: string; message: string }>
  >([]);

  // Dragging state
  const dragRef = useRef<{
    stableKey: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const loadDraft = useCallback(async () => {
    if (!activeWarehouseId) return;
    try {
      const [draftRes, zoneRes] = await Promise.all([
        apiRequest<{ layout: LayoutDraftData }>(`/warehouses/${activeWarehouseId}/layouts/draft`, {
          method: 'POST',
        }),
        apiRequest<{ zones: ZoneOption[] }>(`/warehouses/${activeWarehouseId}/zones`),
      ]);
      setDraft(draftRes.layout);
      setElements(draftRes.layout.elements);
      setZones(zoneRes.zones);
      setSelectedKey(draftRes.layout.elements[0]?.stableKey ?? null);
      setHistory([]);
      setFuture([]);
      setDirty(false);
      setValidationIssues([]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load layout draft', 'error');
    }
  }, [activeWarehouseId, toast]);

  useEffect(() => {
    void loadDraft();
  }, [loadDraft]);

  const commitElements = useCallback(
    (updater: (prev: LayoutElementInput[]) => LayoutElementInput[]) => {
      setElements((prev) => {
        const next = updater(prev);
        setHistory((h) => [...h.slice(-24), prev]);
        setFuture([]);
        setDirty(true);
        return next;
      });
    },
    [],
  );

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [elements, ...f]);
    setElements(prev);
    setDirty(true);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, elements]);
    setElements(next);
    setDirty(true);
  };

  const selectedEl = useMemo(
    () => elements.find((e) => e.stableKey === selectedKey) ?? null,
    [elements, selectedKey],
  );

  const bayCount = useMemo(() => elements.filter((e) => e.type === 'DOCK_BAY').length, [elements]);
  const stagingOptions = useMemo(
    () => elements.filter((e) => e.type === 'STAGING'),
    [elements],
  );

  const handleAddElement = (toolType: ElementType) => {
    const tool = PALETTE_TOOLS.find((t) => t.type === toolType)!;
    const countOfType = elements.filter((e) => e.type === toolType).length + 1;
    const stableKey = `${toolType.toLowerCase()}-${Date.now().toString(36)}`;

    let name = `${tool.label} ${countOfType}`;
    let prefix = `S${countOfType}`;
    const config: LayoutElementInput['config'] = {};
    let x = 3 + ((countOfType * 2) % 14);
    let y = 3 + ((countOfType * 2) % 10);

    if (toolType === 'DOCK_BAY') {
      const bayNum = bayCount + 1;
      name = `BAY ${bayNum}`;
      prefix = `BAY-${bayNum}`;
      x = Math.min((activeWh?.widthM ?? 40) - 6, 4 + (bayNum - 1) * 7);
      y = 0.4;
      config.wallEdge = 'N';
      config.bayStatus = 'ACTIVE';
      config.linkedStagingKey = null;
    } else if (tool.isStorage) {
      prefix =
        toolType === 'FLOOR_BLOCK'
          ? String.fromCharCode(65 + Math.min(25, countOfType - 1))
          : toolType === 'RACK'
            ? `R${countOfType}`
            : toolType === 'STAGING'
              ? `STG${countOfType}`
              : toolType === 'OVERFLOW'
                ? `OV${countOfType}`
                : `Q${countOfType}`;
      name = toolType === 'FLOOR_BLOCK' ? `Block ${prefix}` : `${tool.label} ${prefix}`;
      config.rows = toolType === 'STAGING' ? 2 : 4;
      config.cols = toolType === 'RACK' ? 2 : 6;
      config.levels = 1;
      config.numbering = { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 };
    }

    const created: LayoutElementInput = {
      stableKey,
      type: toolType,
      name,
      prefix,
      x,
      y,
      width: tool.defaultW,
      height: tool.defaultH,
      rotation: 0,
      isStorage: tool.isStorage,
      config,
      style: {},
    };

    commitElements((prev) => [...prev, created]);
    setSelectedKey(stableKey);
    toast(`Added ${name}`, 'info');
  };

  const updateSelected = (patch: Partial<LayoutElementInput>) => {
    if (!selectedKey) return;
    commitElements((prev) =>
      prev.map((e) => (e.stableKey === selectedKey ? { ...e, ...patch } : e)),
    );
  };

  const updateSelectedConfig = (configPatch: Partial<LayoutElementInput['config']>) => {
    if (!selectedKey) return;
    commitElements((prev) =>
      prev.map((e) =>
        e.stableKey === selectedKey ? { ...e, config: { ...e.config, ...configPatch } } : e,
      ),
    );
  };

  const handleSnapBayToWall = (edge: WallEdge) => {
    if (!selectedEl || selectedEl.type !== 'DOCK_BAY') return;
    const whW = activeWh?.widthM ?? 40;
    const whH = activeWh?.lengthM ?? 28;
    const lengthSpan = Math.max(selectedEl.width, selectedEl.height);
    const depth = 1.4;

    let patch: Partial<LayoutElementInput> = {};
    if (edge === 'N') patch = { y: 0.4, width: lengthSpan, height: depth };
    else if (edge === 'S') patch = { y: whH - depth - 0.4, width: lengthSpan, height: depth };
    else if (edge === 'W') patch = { x: 0.4, width: depth, height: lengthSpan };
    else if (edge === 'E') patch = { x: whW - depth - 0.4, width: depth, height: lengthSpan };

    commitElements((prev) =>
      prev.map((e) =>
        e.stableKey === selectedEl.stableKey
          ? { ...e, ...patch, config: { ...e.config, wallEdge: edge } }
          : e,
      ),
    );
  };

  const handleToggleBlockedCell = (stableKey: string, cellKey: string) => {
    commitElements((prev) =>
      prev.map((e) => {
        if (e.stableKey !== stableKey) return e;
        const cur = new Set(e.config.blockedCells ?? []);
        if (cur.has(cellKey)) cur.delete(cellKey);
        else cur.add(cellKey);
        return { ...e, config: { ...e.config, blockedCells: Array.from(cur) } };
      }),
    );
  };

  const handleRemoveSelected = () => {
    if (!selectedEl) return;
    const name = selectedEl.name;
    commitElements((prev) => prev.filter((e) => e.stableKey !== selectedEl.stableKey));
    setSelectedKey(null);
    toast(`Removed ${name} from draft`, 'info');
  };

  const handleSaveDraft = async (): Promise<boolean> => {
    if (!draft) return false;
    setSaving(true);
    try {
      const res = await apiRequest<{ layout: LayoutDraftData }>(`/layouts/${draft.id}/elements`, {
        method: 'PUT',
        body: JSON.stringify({ revision: draft.revision, elements }),
      });
      setDraft(res.layout);
      setDirty(false);
      toast('Draft saved', 'success');
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleValidate = async () => {
    if (dirty) {
      const ok = await handleSaveDraft();
      if (!ok) return;
    }
    if (!draft) return;
    try {
      const res = await apiRequest<{
        valid: boolean;
        issues: Array<{ severity: string; message: string }>;
        totalSlots: number;
        totalBays: number;
      }>(`/layouts/${draft.id}/validate`, { method: 'POST' });
      setValidationIssues(res.issues);
      if (res.valid) {
        toast(
          `Layout valid! ${res.totalSlots} pallet slots · ${res.totalBays} unified bays`,
          'success',
        );
      } else {
        toast(`Found ${res.issues.length} validation issue(s)`, 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Validation failed', 'error');
    }
  };

  const handlePublish = async () => {
    if (!draft) return;
    setPublishing(true);
    try {
      if (dirty) {
        const ok = await handleSaveDraft();
        if (!ok) return;
      }
      const res = await apiRequest<{ totalSlots: number; totalBays: number }>(
        `/layouts/${draft.id}/publish`,
        { method: 'POST' },
      );
      toast(
        `Published v${draft.versionNo}! ${res.totalSlots} slots & ${res.totalBays} bays are now live.`,
        'success',
      );
      await loadDraft();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Publish failed — check validation issues', 'error');
    } finally {
      setPublishing(false);
    }
  };

  // Pointer drag handlers on SVG canvas
  const handlePointerDownEl = (e: React.PointerEvent, el: LayoutElementInput) => {
    e.stopPropagation();
    setSelectedKey(el.stableKey);
    dragRef.current = {
      stableKey: el.stableKey,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
    };
  };

  const handlePointerMoveStage = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startClientX) / (CANVAS_SCALE * zoom);
    const dy = (e.clientY - dragRef.current.startClientY) / (CANVAS_SCALE * zoom);
    const nextX = Math.max(0.2, Math.round((dragRef.current.origX + dx) * 2) / 2);
    const nextY = Math.max(0.2, Math.round((dragRef.current.origY + dy) * 2) / 2);
    const key = dragRef.current.stableKey;
    setElements((prev) =>
      prev.map((el) => (el.stableKey === key ? { ...el, x: nextX, y: nextY } : el)),
    );
    setDirty(true);
  };

  const handlePointerUpStage = () => {
    dragRef.current = null;
  };

  const selectedSlotsPreview = useMemo(
    () => (selectedEl ? generateSlotsForElement(selectedEl) : []),
    [selectedEl],
  );

  const clientValidation = useMemo(() => validateLayoutElements(elements), [elements]);
  const whW = activeWh?.widthM ?? 40;
  const whH = activeWh?.lengthM ?? 28;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - var(--topbar-height))' }}>
      {/* Designer Studio Sub-Topbar */}
      <div
        className="row-between"
        style={{
          padding: '10px 20px',
          background: 'var(--color-bg-surface)',
          borderBottom: '1px solid var(--color-border-subtle)',
          flexWrap: 'wrap',
        }}
      >
        <div className="row">
          <strong>{activeWh?.name ?? 'Warehouse'}</strong>
          <span className="badge badge-neutral">
            Draft v{draft?.versionNo ?? 1} {dirty ? '· Unsaved' : '· Saved'}
          </span>
          <span className="badge badge-brand">
            {clientValidation.totalSlots} Slots · {clientValidation.totalBays} Bays
          </span>
        </div>

        <div className="row">
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo"
          >
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleSaveDraft()}
            disabled={!dirty || saving}
          >
            <Save size={15} />
            <span>{saving ? 'Saving...' : 'Save Draft'}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleValidate()}>
            <CheckCircle2 size={15} />
            <span>Validate</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handlePublish()}
            disabled={publishing}
          >
            <UploadCloud size={15} />
            <span>{publishing ? 'Publishing...' : 'Publish Layout'}</span>
          </button>
        </div>
      </div>

      {/* 3-Pane Studio */}
      <div className="designer-studio" style={{ flex: 1 }}>
        {/* Left Elements Palette */}
        <aside className="designer-palette">
          <div className="label-sm" style={{ marginBottom: 4 }}>
            Elements (Click to Add)
          </div>
          {PALETTE_TOOLS.map((tool) => (
            <button
              key={tool.type}
              type="button"
              className={`palette-tile ${selectedEl?.type === tool.type ? 'active' : ''}`}
              onClick={() => handleAddElement(tool.type)}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          ))}

          <div
            className="card card-compact stack-sm"
            style={{ marginTop: 'auto', background: 'var(--color-bg-canvas)' }}
          >
            <div className="text-xs" style={{ fontWeight: 700 }}>
              Quick Tips
            </div>
            <p className="text-xs text-muted">
              Drag any element on the floor grid. Click individual cells inside a selected block to
              mark pillars/blocked slots.
            </p>
          </div>
        </aside>

        {/* Center Interactive Architectural Canvas */}
        <section
          className="designer-stage"
          onPointerMove={handlePointerMoveStage}
          onPointerUp={handlePointerUpStage}
          onClick={() => setSelectedKey(null)}
        >
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid var(--color-border-default)',
              borderRadius: 12,
              boxShadow: 'var(--shadow-sm)',
              position: 'relative',
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          >
            <svg
              width={whW * CANVAS_SCALE}
              height={whH * CANVAS_SCALE}
              viewBox={`0 0 ${whW * CANVAS_SCALE} ${whH * CANVAS_SCALE}`}
              style={{ display: 'block', userSelect: 'none' }}
            >
              {/* Subtle architectural outer wall inside canvas */}
              <rect
                x={16}
                y={16}
                width={whW * CANVAS_SCALE - 32}
                height={whH * CANVAS_SCALE - 32}
                rx={10}
                fill="none"
                stroke="#CBD5E1"
                strokeWidth={1.5}
              />

              {/* Ruler ticks */}
              {Array.from({ length: Math.floor(whW / 2) + 1 }).map((_, idx) => (
                <text
                  key={`rx-${idx}`}
                  x={idx * 2 * CANVAS_SCALE + 4}
                  y={11}
                  fontSize={9}
                  fill="#94A3B8"
                >
                  {idx * 2}m
                </text>
              ))}

              {elements.map((el) => {
                const isSelected = el.stableKey === selectedKey;
                const x = el.x * CANVAS_SCALE;
                const y = el.y * CANVAS_SCALE;
                const w = el.width * CANVAS_SCALE;
                const h = el.height * CANVAS_SCALE;
                const slots = el.isStorage ? generateSlotsForElement(el) : [];

                const zoneObj = zones.find((z) => z.id === el.config.zoneId);
                const strokeColor = isSelected
                  ? '#2563EB'
                  : el.type === 'DOCK_BAY'
                    ? '#1B5E3A'
                    : zoneObj?.color ??
                      (el.type === 'STAGING'
                        ? '#F59E0B'
                        : el.type === 'OVERFLOW'
                          ? '#FB923C'
                          : '#94A3B8');

                const fillColor =
                  el.type === 'DOCK_BAY'
                    ? '#E9F5EE'
                    : el.type === 'PATH'
                      ? '#F1F5F9'
                      : el.type === 'STAGING'
                        ? '#FFFBEB'
                        : el.type === 'OVERFLOW'
                          ? '#FFF7ED'
                          : el.type === 'PILLAR'
                            ? '#475569'
                            : zoneObj?.color
                              ? `${zoneObj.color}16`
                              : '#F8FAFC';

                return (
                  <g
                    key={el.stableKey}
                    onPointerDown={(e) => handlePointerDownEl(e, el)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ cursor: 'grab' }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={6}
                      fill={fillColor}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2.6 : 1.5}
                      strokeDasharray={el.type === 'PATH' ? '6 4' : undefined}
                    />

                    {/* Header Label */}
                    <text
                      x={el.type === 'DOCK_BAY' || el.type === 'PATH' ? x + w / 2 : x + 6}
                      y={el.type === 'DOCK_BAY' || el.type === 'PATH' ? y + h / 2 + 4 : y - 5}
                      textAnchor={el.type === 'DOCK_BAY' || el.type === 'PATH' ? 'middle' : 'start'}
                      fontSize={10.5}
                      fontWeight={700}
                      fill={el.type === 'PILLAR' ? '#FFFFFF' : '#1E293B'}
                      transform={
                        el.type === 'DOCK_BAY' && h > w
                          ? `rotate(-90 ${x + w / 2} ${y + h / 2})`
                          : undefined
                      }
                    >
                      {el.type === 'DOCK_BAY' ? `${el.prefix || el.name} ↕` : el.name}
                    </text>

                    {/* Preview generated slot cells */}
                    {slots
                      .filter((s) => s.level === 1)
                      .map((s) => {
                        const cellKey = `${s.row}-${s.col}`;
                        const sx = s.x * CANVAS_SCALE + 2;
                        const sy = s.y * CANVAS_SCALE + 2;
                        const sw = Math.max(6, s.w * CANVAS_SCALE - 4);
                        const sh = Math.max(6, s.h * CANVAS_SCALE - 4);
                        const isBlocked = s.status === 'BLOCKED';
                        return (
                          <g
                            key={s.code}
                            onClick={(ev) => {
                              if (!isSelected) return;
                              ev.stopPropagation();
                              handleToggleBlockedCell(el.stableKey, cellKey);
                            }}
                          >
                            <title>
                              {s.code} {isSelected ? '(Click cell to toggle Blocked/Pillar)' : ''}
                            </title>
                            <rect
                              x={sx}
                              y={sy}
                              width={sw}
                              height={sh}
                              rx={3}
                              fill={isBlocked ? '#475569' : '#FFFFFF'}
                              fillOpacity={isBlocked ? 0.95 : 0.72}
                              stroke={isBlocked ? '#1E293B' : strokeColor}
                              strokeWidth={0.9}
                            />
                            {isBlocked && (
                              <text
                                x={sx + sw / 2}
                                y={sy + sh / 2 + 3}
                                textAnchor="middle"
                                fontSize={7}
                                fontWeight={700}
                                fill="#FFFFFF"
                              >
                                BLK
                              </text>
                            )}
                          </g>
                        );
                      })}

                    {/* Corner selection handles */}
                    {isSelected && (
                      <>
                        <rect x={x - 4} y={y - 4} width={8} height={8} fill="#2563EB" rx={2} />
                        <rect x={x + w - 4} y={y - 4} width={8} height={8} fill="#2563EB" rx={2} />
                        <rect x={x - 4} y={y + h - 4} width={8} height={8} fill="#2563EB" rx={2} />
                        <rect x={x + w - 4} y={y + h - 4} width={8} height={8} fill="#2563EB" rx={2} />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Floating Zoom Controls */}
          <div
            className="row"
            style={{
              position: 'fixed',
              bottom: 22,
              right: 'calc(var(--inspector-width) + 24px)',
              background: 'var(--color-bg-surface)',
              padding: '4px 8px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-border-default)',
              boxShadow: 'var(--shadow-sm)',
              gap: 6,
            }}
          >
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
              aria-label="Zoom out"
            >
              <Minus size={14} />
            </button>
            <span className="text-xs tnum" style={{ fontWeight: 600, minWidth: 42, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
              aria-label="Zoom in"
            >
              <Plus size={14} />
            </button>
          </div>
        </section>

        {/* Right Properties Inspector */}
        <aside className="designer-inspector">
          {validationIssues.length > 0 && (
            <div className="card card-compact stack-sm" style={{ borderColor: 'var(--color-warning)' }}>
              <strong className="text-xs">Validation Messages</strong>
              {validationIssues.map((iss, i) => (
                <div
                  key={i}
                  className={`badge ${iss.severity === 'ERROR' ? 'badge-danger' : 'badge-warning'}`}
                  style={{ whiteSpace: 'normal', borderRadius: 8 }}
                >
                  {iss.message}
                </div>
              ))}
            </div>
          )}

          {!selectedEl ? (
            <div className="stack">
              <h2 className="section-title">Store Overview</h2>
              <p className="text-muted">
                Click any block, rack, or bay on the canvas to configure its properties, or click an
                item on the left palette to add it.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleAddElement('DOCK_BAY')}
              >
                <Plus size={16} />
                <span>Add Unified Bay ({bayCount} Active)</span>
              </button>
            </div>
          ) : selectedEl.type === 'DOCK_BAY' ? (
            /* ── UNIFIED BAY INSPECTOR (matches 07_customizable_bays.jpg) ── */
            <div className="stack">
              <div className="row-between">
                <h2 className="section-title">Bay Properties</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleAddElement('DOCK_BAY')}
                >
                  <Plus size={14} />
                  <span>Add Bay</span>
                </button>
              </div>

              <div className="field">
                <label>Bay Code</label>
                <input
                  className="input mono-code"
                  value={selectedEl.prefix}
                  onChange={(e) =>
                    updateSelected({
                      prefix: e.target.value.toUpperCase(),
                      name: e.target.value.toUpperCase(),
                    })
                  }
                />
              </div>

              <div className="field">
                <label>Function</label>
                <div className="badge badge-brand" style={{ padding: '8px 12px', borderRadius: 10 }}>
                  <ArrowUpDown size={14} />
                  <span>Receiving & Sending (Unified)</span>
                </div>
              </div>

              <div className="field">
                <label>Wall / Edge</label>
                <select
                  className="select"
                  value={selectedEl.config.wallEdge ?? 'N'}
                  onChange={(e) => handleSnapBayToWall(e.target.value as WallEdge)}
                >
                  <option value="N">North Wall (Top)</option>
                  <option value="S">South Wall (Bottom)</option>
                  <option value="W">West Wall (Left)</option>
                  <option value="E">East Wall (Right)</option>
                  <option value="INTERIOR">Interior Opening</option>
                </select>
              </div>

              <div className="field">
                <label>Width (m)</label>
                <input
                  type="number"
                  step="0.5"
                  min="2"
                  max="15"
                  className="input"
                  value={Math.max(selectedEl.width, selectedEl.height)}
                  onChange={(e) => {
                    const val = Math.max(2, Number(e.target.value) || 4.5);
                    const isVert =
                      selectedEl.config.wallEdge === 'W' || selectedEl.config.wallEdge === 'E';
                    updateSelected(isVert ? { height: val } : { width: val });
                  }}
                />
              </div>

              <div className="field">
                <label>Linked Staging Area</label>
                <select
                  className="select"
                  value={selectedEl.config.linkedStagingKey ?? ''}
                  onChange={(e) =>
                    updateSelectedConfig({ linkedStagingKey: e.target.value || null })
                  }
                >
                  <option value="">None</option>
                  {stagingOptions.map((st) => (
                    <option key={st.stableKey} value={st.stableKey}>
                      {st.name} ({st.prefix})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Status</label>
                <select
                  className="select"
                  value={selectedEl.config.bayStatus ?? 'ACTIVE'}
                  onChange={(e) =>
                    updateSelectedConfig({
                      bayStatus: e.target.value as 'ACTIVE' | 'MAINTENANCE' | 'BLOCKED',
                    })
                  }
                >
                  <option value="ACTIVE">● Active</option>
                  <option value="MAINTENANCE">● Maintenance</option>
                  <option value="BLOCKED">● Blocked</option>
                </select>
              </div>

              <div className="badge badge-success" style={{ padding: '8px 12px', borderRadius: 10 }}>
                {bayCount} Active Bay{bayCount === 1 ? '' : 's'} in Store
              </div>

              <button type="button" className="btn btn-danger" onClick={handleRemoveSelected}>
                <Trash2 size={15} />
                <span>Remove Bay</span>
              </button>
            </div>
          ) : (
            /* ── STORAGE BLOCK / RACK / ELEMENT INSPECTOR (matches 01_layout_designer.jpg) ── */
            <div className="stack">
              <h2 className="section-title">{selectedEl.name} Properties</h2>

              <div className="field">
                <label>Display Name</label>
                <input
                  className="input"
                  value={selectedEl.name}
                  onChange={(e) => updateSelected({ name: e.target.value })}
                />
              </div>

              {selectedEl.isStorage && (
                <>
                  <div className="field">
                    <label>Code Prefix</label>
                    <input
                      className="input mono-code"
                      value={selectedEl.prefix}
                      onChange={(e) => updateSelected({ prefix: e.target.value.toUpperCase() })}
                    />
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label>Rows</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        className="input"
                        value={selectedEl.config.rows ?? 1}
                        onChange={(e) =>
                          updateSelectedConfig({ rows: Math.max(1, Number(e.target.value) || 1) })
                        }
                      />
                    </div>
                    <div className="field">
                      <label>Columns</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        className="input"
                        value={selectedEl.config.cols ?? 1}
                        onChange={(e) =>
                          updateSelectedConfig({ cols: Math.max(1, Number(e.target.value) || 1) })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label>Stack Levels</label>
                      <input
                        type="number"
                        min="1"
                        max="6"
                        className="input"
                        value={selectedEl.config.levels ?? 1}
                        onChange={(e) =>
                          updateSelectedConfig({
                            levels: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label>Numbering</label>
                      <select
                        className="select"
                        value={selectedEl.config.numbering?.direction ?? 'LTR'}
                        onChange={(e) =>
                          updateSelectedConfig({
                            numbering: {
                              startRow: selectedEl.config.numbering?.startRow ?? 1,
                              startCol: selectedEl.config.numbering?.startCol ?? 1,
                              rowStyle: selectedEl.config.numbering?.rowStyle ?? 'NUM',
                              pad: selectedEl.config.numbering?.pad ?? 2,
                              direction: e.target.value as NumberingDirection,
                            },
                          })
                        }
                      >
                        <option value="LTR">Left → Right</option>
                        <option value="RTL">Right → Left</option>
                        <option value="SNAKE">Snake</option>
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label>Assigned Zone (Country / Group)</label>
                    <select
                      className="select"
                      value={selectedEl.config.zoneId ?? ''}
                      onChange={(e) => updateSelectedConfig({ zoneId: e.target.value || null })}
                    >
                      <option value="">Unassigned / General</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name} {z.countryIso2 ? `(${z.countryIso2})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="card card-compact stack-sm" style={{ background: 'var(--color-brand-soft)' }}>
                    <strong style={{ color: 'var(--color-brand-primary)', fontSize: 13 }}>
                      {selectedSlotsPreview.length} Pallet Slots Generated
                    </strong>
                    {selectedSlotsPreview.length > 0 && (
                      <span className="mono-code text-xs">
                        {selectedSlotsPreview[0].code} →{' '}
                        {selectedSlotsPreview[selectedSlotsPreview.length - 1].code}
                      </span>
                    )}
                    <span className="text-xs text-muted">
                      Tip: Click any cell inside this block on the map to mark/unmark a Pillar.
                    </span>
                  </div>
                </>
              )}

              <div className="grid-2">
                <div className="field">
                  <label>Width (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    className="input"
                    value={selectedEl.width}
                    onChange={(e) => updateSelected({ width: Math.max(1, Number(e.target.value) || 2) })}
                  />
                </div>
                <div className="field">
                  <label>Height (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    className="input"
                    value={selectedEl.height}
                    onChange={(e) => updateSelected({ height: Math.max(1, Number(e.target.value) || 2) })}
                  />
                </div>
              </div>

              <button type="button" className="btn btn-danger" onClick={handleRemoveSelected}>
                <Trash2 size={15} />
                <span>Remove Element</span>
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
