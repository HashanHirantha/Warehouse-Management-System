import React from 'react';
import { COUNTRY_COLORS } from '@basilur/shared';

export interface MapElement {
  id: string;
  stableKey: string;
  type: string;
  name: string;
  prefix: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  isStorage: boolean;
  config: Record<string, unknown>;
}

export interface MapBay {
  id: string;
  elementStableKey: string;
  code: string;
  name: string;
  wallEdge: string;
  status: string;
  currentActivity: string;
  currentContainerOrder?: { contNo: string } | null;
}

export interface MapLocation {
  id: string;
  elementStableKey: string;
  code: string;
  row: number;
  col: number;
  level: number;
  type: string;
  status: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zone?: { id: string; code: string; name: string; color: string; countryIso2?: string | null } | null;
  primaryCountryIso2: string | null;
  countries: string[];
  containers: string[];
  totalCartons: number;
  isMixed: boolean;
  expiryState: 'OK' | 'SOON' | 'EXPIRED';
  isReserved: boolean;
  countStatus: string;
  lockedByName: string | null;
  pallets: Array<{
    id: string;
    lpn: string;
    fgPalletNo: string | null;
    isMixed: boolean;
    status: string;
    lines: Array<{
      id: string;
      qtyCartons: number;
      jobNo: string | null;
      product: {
        id: string;
        itemCode: string;
        description: string;
        barcodes: Array<{ barcode: string }>;
      };
      containerOrder?: {
        id: string;
        contNo: string;
        countryIso2: string;
        client?: { name: string };
        country?: { name: string; color: string };
      } | null;
      lot?: { lotCode: string; bestBefore: string | null } | null;
    }>;
  }>;
}

export type MapColorMode = 'COUNT' | 'COUNTRY' | 'OCCUPANCY' | 'EXPIRY' | 'ZONE';

interface WarehouseMapViewProps {
  widthM: number;
  lengthM: number;
  elements: MapElement[];
  bays: MapBay[];
  locations: MapLocation[];
  colorMode: MapColorMode;
  selectedLocationId?: string | null;
  highlightedLocationIds?: ReadonlySet<string>;
  onSelectLocation?: (loc: MapLocation) => void;
  filterElementKey?: string;
  compact?: boolean;
}

const SCALE = 24;

function getSlotFill(
  loc: MapLocation,
  mode: MapColorMode,
  isSelected: boolean,
  isHighlighted: boolean,
): { fill: string; stroke: string; pattern?: boolean } {
  if (loc.status === 'BLOCKED') return { fill: '#475569', stroke: '#334155' };
  if (isSelected) return { fill: '#2563EB', stroke: '#1E40AF' };
  if (isHighlighted) return { fill: '#2563EB', stroke: '#1D4ED8' };

  // Special non-count buffer zones (Staging / Quarantine) keep distinct calm tints when empty
  if (loc.pallets.length === 0 && loc.type === 'STAGING' && mode !== 'OCCUPANCY') {
    return { fill: '#FEF3C7', stroke: '#FCD34D' };
  }
  if (loc.pallets.length === 0 && loc.type === 'QUARANTINE' && mode !== 'OCCUPANCY') {
    return { fill: '#FEE2E2', stroke: '#FCA5A5' };
  }

  if (mode === 'COUNT') {
    switch (loc.countStatus) {
      case 'DONE':
        return { fill: '#10B981', stroke: '#059669' };
      case 'EMPTY':
        return { fill: '#ECFDF5', stroke: '#6EE7B7' };
      case 'IN_PROGRESS':
        return { fill: '#2563EB', stroke: '#1D4ED8' };
      case 'RECOUNT':
        return { fill: '#F59E0B', stroke: '#D97706' };
      default:
        return { fill: '#F1F5F9', stroke: '#CBD5E1' };
    }
  }

  if (mode === 'EXPIRY') {
    if (loc.pallets.length === 0) return { fill: '#F8FAFC', stroke: '#CBD5E1' };
    if (loc.expiryState === 'EXPIRED') return { fill: '#EF4444', stroke: '#B91C1C' };
    if (loc.expiryState === 'SOON') return { fill: '#F59E0B', stroke: '#B45309' };
    return { fill: '#DCFCE7', stroke: '#86EFAC' };
  }

  if (mode === 'OCCUPANCY') {
    if (loc.isReserved) return { fill: '#FEF3C7', stroke: '#F59E0B' };
    if (loc.pallets.length > 0) return { fill: '#FCA5A5', stroke: '#DC2626' };
    return { fill: '#DCFCE7', stroke: '#86EFAC' };
  }

  if (mode === 'ZONE') {
    if (loc.zone?.color) return { fill: `${loc.zone.color}33`, stroke: loc.zone.color };
    return { fill: '#F1F5F9', stroke: '#CBD5E1' };
  }

  // COUNTRY mode (default for Find Stock)
  if (loc.pallets.length === 0) return { fill: '#F8FAFC', stroke: '#CBD5E1' };
  if (loc.isMixed) return { fill: '#FEF3C7', stroke: '#D97706', pattern: true };
  const cInfo = loc.primaryCountryIso2 ? COUNTRY_COLORS[loc.primaryCountryIso2] : null;
  if (cInfo) return { fill: cInfo.bg, stroke: cInfo.color };
  return { fill: '#E2E8F0', stroke: '#64748B' };
}

export const WarehouseMapView: React.FC<WarehouseMapViewProps> = ({
  widthM,
  lengthM,
  elements,
  bays,
  locations,
  colorMode,
  selectedLocationId,
  highlightedLocationIds,
  onSelectLocation,
  filterElementKey,
  compact = false,
}) => {
  const visibleElements = filterElementKey
    ? elements.filter((e) => e.stableKey === filterElementKey)
    : elements;
  const visibleLocations = filterElementKey
    ? locations.filter((l) => l.elementStableKey === filterElementKey)
    : locations;

  const bayByKey = new Map(bays.map((b) => [b.elementStableKey, b]));

  let minX = -8;
  let minY = -8;
  let vbW = widthM * SCALE + 16;
  let vbH = lengthM * SCALE + 16;

  if (filterElementKey && visibleElements[0]) {
    const el = visibleElements[0];
    minX = (el.x - 1.2) * SCALE;
    minY = (el.y - 1.5) * SCALE;
    vbW = (el.width + 2.4) * SCALE;
    vbH = (el.height + 2.6) * SCALE;
  }

  // Separate non-bay elements from bays so bays sit cleanly on top of the outer wall border
  const nonBayElements = visibleElements.filter((e) => e.type !== 'DOCK_BAY');
  const bayElements = visibleElements.filter((e) => e.type === 'DOCK_BAY');

  // Collect active counter floating tags to render on the VERY TOP SVG layer (never clipped by next row!)
  const floatingCounterBadges =
    colorMode === 'COUNT'
      ? visibleLocations.filter((loc) => Boolean(loc.lockedByName) && loc.status !== 'BLOCKED')
      : [];

  return (
    <div className="map-container">
      <svg
        viewBox={`${minX} ${minY} ${vbW} ${vbH}`}
        style={{ width: '100%', height: 'auto', maxHeight: compact ? 330 : 560, display: 'block' }}
        role="img"
        aria-label="Interactive Warehouse Floor Map"
      >
        <defs>
          <pattern
            id="mixed-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#FEF3C7" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#D97706" strokeWidth="2" />
          </pattern>
          <filter id="badge-shadow" x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#0F172A" floodOpacity="0.16" />
          </filter>
        </defs>

        {/* Layer 1: Outer warehouse floor boundary */}
        {!filterElementKey && (
          <rect
            x={16}
            y={16}
            width={widthM * SCALE - 32}
            height={lengthM * SCALE - 32}
            rx={12}
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth={2}
          />
        )}

        {/* Layer 2: Forklift paths, obstacles & storage block frames */}
        {nonBayElements.map((el) => {
          const x = el.x * SCALE;
          const y = el.y * SCALE;
          const w = el.width * SCALE;
          const h = el.height * SCALE;

          if (el.type === 'PATH' || el.type === 'WALKWAY') {
            return (
              <g key={el.stableKey}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={6}
                  fill="#F1F5F9"
                  stroke="#CBD5E1"
                  strokeDasharray="6 4"
                />
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 4}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#64748B"
                  letterSpacing="0.08em"
                >
                  ←  {el.name}  →
                </text>
              </g>
            );
          }

          if (el.type === 'PILLAR' || el.type === 'RESTRICTED' || el.type === 'OFFICE') {
            return (
              <g key={el.stableKey}>
                <rect x={x} y={y} width={w} height={h} rx={4} fill="#E2E8F0" stroke="#64748B" />
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 4}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill="#334155"
                >
                  {el.name}
                </text>
              </g>
            );
          }

          // Storage block outer container frame (compact 18px header strip so it never clips neighbors)
          const frameStroke =
            el.type === 'STAGING'
              ? '#F59E0B'
              : el.type === 'OVERFLOW'
                ? '#FB923C'
                : el.type === 'QUARANTINE'
                  ? '#EF4444'
                  : '#CBD5E1';
          const frameFill =
            el.type === 'STAGING'
              ? '#FFFBEB'
              : el.type === 'OVERFLOW'
                ? '#FFF7ED'
                : el.type === 'QUARANTINE'
                  ? '#FEF2F2'
                  : '#F8FAFC';

          return (
            <g key={el.stableKey}>
              <rect
                x={x - 5}
                y={y - 18}
                width={w + 10}
                height={h + 23}
                rx={8}
                fill={frameFill}
                stroke={frameStroke}
                strokeWidth={1.4}
              />
              <text x={x + 1} y={y - 5} fontSize={10.5} fontWeight={700} fill="#334155">
                {el.name}
              </text>
            </g>
          );
        })}

        {/* Layer 3: Unified Receiving & Sending Bays (clean code only — never crammed with container codes!) */}
        {bayElements.map((el) => {
          const x = el.x * SCALE;
          const y = el.y * SCALE;
          const w = el.width * SCALE;
          const h = el.height * SCALE;
          const bay = bayByKey.get(el.stableKey);
          const isMaint = bay?.status === 'MAINTENANCE' || bay?.status === 'BLOCKED';
          const isBusy = bay?.status === 'BUSY';
          const fill = isMaint ? '#FEE2E2' : isBusy ? '#DBEAFE' : '#E9F5EE';
          const stroke = isMaint ? '#DC2626' : isBusy ? '#2563EB' : '#1B5E3A';
          const isVertical = h > w;
          const label = `${bay?.code ?? el.prefix ?? el.name} ↕`;

          return (
            <g key={el.stableKey}>
              <title>
                {label} · Unified Receiving & Sending · Status: {bay?.status ?? 'ACTIVE'}
                {bay?.currentContainerOrder
                  ? ` · Active container: ${bay.currentContainerOrder.contNo}`
                  : ''}
              </title>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={6}
                fill={fill}
                stroke={stroke}
                strokeWidth={1.8}
              />
              <text
                x={x + w / 2}
                y={y + h / 2 + 4}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill={stroke}
                transform={isVertical ? `rotate(-90 ${x + w / 2} ${y + h / 2})` : undefined}
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* Layer 4: Individual Pallet Slot Cells */}
        {visibleLocations.map((loc) => {
          const x = loc.x * SCALE + 2;
          const y = loc.y * SCALE + 2;
          const w = Math.max(8, loc.w * SCALE - 4);
          const h = Math.max(8, loc.h * SCALE - 4);
          const isSelected = loc.id === selectedLocationId;
          const isHighlighted = Boolean(highlightedLocationIds?.has(loc.id));
          const colors = getSlotFill(loc, colorMode, isSelected, isHighlighted);

          return (
            <g
              key={loc.id}
              onClick={() => onSelectLocation?.(loc)}
              style={{ cursor: onSelectLocation ? 'pointer' : 'default' }}
            >
              <title>
                {loc.code} · {loc.pallets.length > 0 ? `${loc.totalCartons} ctns` : 'Empty'}
                {loc.containers.length > 0 ? ` · ${loc.containers.join(', ')}` : ''}
              </title>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={4}
                fill={colors.pattern ? 'url(#mixed-hatch)' : colors.fill}
                stroke={colors.stroke}
                strokeWidth={isSelected || isHighlighted ? 2.2 : 1.1}
              />

              {/* Blocked pillar indicator */}
              {loc.status === 'BLOCKED' && (
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 3}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={700}
                  fill="#FFFFFF"
                >
                  BLK
                </text>
              )}

              {/* Search match pin dot */}
              {isHighlighted && loc.status !== 'BLOCKED' && (
                <circle cx={x + w / 2} cy={y + h / 2} r={4.5} fill="#FFFFFF" />
              )}

              {/* Selected or zoomed block cell label */}
              {(isSelected || (filterElementKey && w >= 24)) && loc.status !== 'BLOCKED' && (
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 3}
                  textAnchor="middle"
                  fontSize={filterElementKey ? 8.5 : 7}
                  fontWeight={700}
                  fill={isSelected ? '#FFFFFF' : '#0F172A'}
                >
                  {filterElementKey ? loc.code.split('-').slice(1).join('-') : loc.code}
                </text>
              )}
            </g>
          );
        })}

        {/* Layer 5 (ALWAYS ON TOP): Floating Active Counter Badges — never clipped by lower rows! */}
        {floatingCounterBadges.map((loc) => {
          const cx = loc.x * SCALE + (loc.w * SCALE) / 2;
          const cy = loc.y * SCALE + loc.h * SCALE + 2;
          const name = loc.lockedByName!;
          const pillW = Math.max(46, name.length * 6.8 + 14);
          return (
            <g key={`badge-${loc.id}`} filter="url(#badge-shadow)" style={{ pointerEvents: 'none' }}>
              <rect
                x={cx - pillW / 2}
                y={cy - 2}
                width={pillW}
                height={18}
                rx={9}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={1.4}
              />
              <text
                x={cx}
                y={cy + 10.5}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={700}
                fill="#1D4ED8"
              >
                {name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
