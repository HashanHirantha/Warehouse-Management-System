import {
  OBSTACLE_ELEMENT_TYPES,
  STORAGE_ELEMENT_TYPES,
  type ElementType,
  type LocationType,
  type NumberingDirection,
} from './constants.js';
import type { LayoutElementInput } from './schemas.js';

export interface GeneratedSlot {
  elementStableKey: string;
  code: string;
  row: number;
  col: number;
  level: number;
  type: LocationType;
  status: 'ACTIVE' | 'BLOCKED';
  zoneId: string | null;
  // Physical canvas coordinates (in meters) for rendering
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutValidationIssue {
  severity: 'ERROR' | 'WARNING';
  code: string;
  message: string;
  elementKeys: string[];
}

function padNum(val: number, pad: number): string {
  return String(val).padStart(pad, '0');
}

function formatRowLabel(rowNum: number, style: 'NUM' | 'ALPHA', pad: number): string {
  if (style === 'ALPHA') {
    const idx = Math.max(0, rowNum - 1);
    return String.fromCharCode(65 + (idx % 26));
  }
  return padNum(rowNum, pad);
}

export function mapElementTypeToLocationType(type: ElementType): LocationType {
  switch (type) {
    case 'STAGING':
      return 'STAGING';
    case 'OVERFLOW':
      return 'OVERFLOW';
    case 'QUARANTINE':
      return 'QUARANTINE';
    default:
      return 'NORMAL';
  }
}

/**
 * Generate all pallet-slot codes and canvas cell geometry for a storage layout element.
 */
export function generateSlotsForElement(el: LayoutElementInput): GeneratedSlot[] {
  if (!STORAGE_ELEMENT_TYPES.has(el.type) || !el.isStorage) {
    return [];
  }

  const rows = Math.max(1, el.config.rows ?? 1);
  const cols = Math.max(1, el.config.cols ?? 1);
  const levels = Math.max(1, el.config.levels ?? 1);
  const numbering = el.config.numbering ?? {
    startRow: 1,
    startCol: 1,
    direction: 'LTR' as NumberingDirection,
    rowStyle: 'NUM' as const,
    pad: 2,
  };
  const blocked = new Set(el.config.blockedCells ?? []);
  const prefix = (el.prefix || el.name || 'S').trim().toUpperCase().replace(/\s+/g, '-');
  const locType = mapElementTypeToLocationType(el.type);
  const zoneId = el.config.zoneId ?? null;

  const cellW = el.width / cols;
  const cellH = el.height / rows;
  const slots: GeneratedSlot[] = [];

  for (let rIdx = 0; rIdx < rows; rIdx++) {
    const rowNum = numbering.startRow + rIdx;
    const rowLabel = formatRowLabel(rowNum, numbering.rowStyle, numbering.pad);

    for (let cIdx = 0; cIdx < cols; cIdx++) {
      let colNum: number;
      if (numbering.direction === 'RTL') {
        colNum = numbering.startCol + (cols - 1 - cIdx);
      } else if (numbering.direction === 'SNAKE' && rIdx % 2 === 1) {
        colNum = numbering.startCol + (cols - 1 - cIdx);
      } else {
        colNum = numbering.startCol + cIdx;
      }

      const colLabel = padNum(colNum, numbering.pad);
      const cellKey = `${rIdx + 1}-${cIdx + 1}`;
      const isBlocked = blocked.has(cellKey);

      for (let lvl = 1; lvl <= levels; lvl++) {
        const levelSuffix = levels > 1 ? `-${lvl}` : '';
        const code = `${prefix}-${rowLabel}-${colLabel}${levelSuffix}`;
        slots.push({
          elementStableKey: el.stableKey,
          code,
          row: rIdx + 1,
          col: cIdx + 1,
          level: lvl,
          type: locType,
          status: isBlocked ? 'BLOCKED' : 'ACTIVE',
          zoneId,
          x: Number((el.x + cIdx * cellW).toFixed(3)),
          y: Number((el.y + rIdx * cellH).toFixed(3)),
          w: Number(cellW.toFixed(3)),
          h: Number(cellH.toFixed(3)),
        });
      }
    }
  }

  return slots;
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  tolerance = 0.05,
): boolean {
  return (
    a.x + tolerance < b.x + b.width &&
    a.x + a.width - tolerance > b.x &&
    a.y + tolerance < b.y + b.height &&
    a.y + a.height - tolerance > b.y
  );
}

/**
 * Validate a warehouse layout draft before publishing.
 */
export function validateLayoutElements(
  elements: LayoutElementInput[],
  occupiedSlotCodes: ReadonlySet<string> = new Set(),
  activeBayKeys: ReadonlySet<string> = new Set(),
): { valid: boolean; issues: LayoutValidationIssue[]; totalSlots: number; totalBays: number } {
  const issues: LayoutValidationIssue[] = [];
  const allSlotCodes = new Map<string, string>();
  const bayCodes = new Map<string, string>();
  let totalSlots = 0;
  let totalBays = 0;

  for (const el of elements) {
    if (el.type === 'DOCK_BAY') {
      totalBays++;
      const code = (el.prefix || el.name).trim().toUpperCase();
      if (bayCodes.has(code)) {
        issues.push({
          severity: 'ERROR',
          code: 'DUPLICATE_BAY_CODE',
          message: `Duplicate bay code "${code}".`,
          elementKeys: [bayCodes.get(code)!, el.stableKey],
        });
      } else {
        bayCodes.set(code, el.stableKey);
      }
      if (el.isStorage) {
        issues.push({
          severity: 'ERROR',
          code: 'BAY_CANNOT_BE_STORAGE',
          message: `Bay "${el.name}" cannot generate storage slots.`,
          elementKeys: [el.stableKey],
        });
      }
    }

    if (el.isStorage && STORAGE_ELEMENT_TYPES.has(el.type)) {
      const slots = generateSlotsForElement(el);
      totalSlots += slots.length;
      for (const s of slots) {
        if (allSlotCodes.has(s.code)) {
          issues.push({
            severity: 'ERROR',
            code: 'DUPLICATE_SLOT_CODE',
            message: `Duplicate slot code "${s.code}". Check block prefixes.`,
            elementKeys: [allSlotCodes.get(s.code)!, el.stableKey],
          });
          break;
        }
        allSlotCodes.set(s.code, el.stableKey);
      }
    }
  }

  // Check storage vs path/bay/wall/restricted overlaps
  const storageEls = elements.filter((e) => e.isStorage && STORAGE_ELEMENT_TYPES.has(e.type));
  const obstacleEls = elements.filter(
    (e) => OBSTACLE_ELEMENT_TYPES.has(e.type) && e.type !== 'PILLAR',
  );

  for (const st of storageEls) {
    for (const obs of obstacleEls) {
      if (rectsOverlap(st, obs)) {
        issues.push({
          severity: 'WARNING',
          code: 'STORAGE_OVERLAPS_NON_STORAGE',
          message: `"${st.name}" overlaps non-storage element "${obs.name}" (${obs.type}).`,
          elementKeys: [st.stableKey, obs.stableKey],
        });
      }
    }
  }

  // Block removing occupied slots
  for (const occupiedCode of occupiedSlotCodes) {
    if (!allSlotCodes.has(occupiedCode)) {
      issues.push({
        severity: 'ERROR',
        code: 'OCCUPIED_SLOT_REMOVED',
        message: `Slot "${occupiedCode}" currently holds stock and cannot be removed until emptied.`,
        elementKeys: [],
      });
    }
  }

  // Block removing bays with an active container assigned
  const currentKeys = new Set(elements.map((e) => e.stableKey));
  for (const busyBayKey of activeBayKeys) {
    if (!currentKeys.has(busyBayKey)) {
      issues.push({
        severity: 'ERROR',
        code: 'ACTIVE_BAY_REMOVED',
        message: `A bay with an active container/transfer cannot be removed until cleared.`,
        elementKeys: [busyBayKey],
      });
    }
  }

  const valid = !issues.some((i) => i.severity === 'ERROR');
  return { valid, issues, totalSlots, totalBays };
}
