import { DEFAULT_ALLOCATION_WEIGHTS } from './constants.js';

export interface AllocationCandidateSlot {
  locationId: string;
  code: string;
  elementStableKey: string;
  zoneId: string | null;
  zoneCountryIso2: string | null;
  type: string;
  status: string;
  capacityPallets: number;
  occupiedPallets: number;
  isReserved: boolean;
  x: number;
  y: number;
  neighborCountries: string[];
  neighborClients: string[];
  neighborContainers: string[];
  neighborJobs: string[];
}

export interface AllocationPalletContext {
  countryIso2: string | null;
  clientId: string | null;
  containerOrderId: string | null;
  jobNo: string | null;
  bayPosition?: { x: number; y: number } | null;
}

export interface AllocationWeights {
  SAME_COUNTRY_ZONE: number;
  SAME_CLIENT: number;
  SAME_CONTAINER: number;
  SAME_JOB: number;
  NEAR_RELATED: number;
  NEAR_BAY: number;
  FEFO: number;
}

export interface SlotSuggestion {
  locationId: string;
  code: string;
  score: number;
  reasons: string[];
}

/**
 * Rule-based smart storage allocation engine (configurable weights, deterministic, zero AI needed).
 */
export function suggestStorageSlots(
  slots: AllocationCandidateSlot[],
  pallet: AllocationPalletContext,
  weights: Partial<AllocationWeights> = {},
  topN = 5,
): SlotSuggestion[] {
  const w: AllocationWeights = { ...DEFAULT_ALLOCATION_WEIGHTS, ...weights };

  const available = slots.filter(
    (s) =>
      s.status === 'ACTIVE' &&
      !s.isReserved &&
      s.occupiedPallets < s.capacityPallets &&
      (s.type === 'NORMAL' || s.type === 'OVERFLOW'),
  );

  const scored: SlotSuggestion[] = available.map((slot) => {
    let score = slot.type === 'NORMAL' ? 10 : 0;
    const reasons: string[] = [];

    if (pallet.countryIso2 && slot.zoneCountryIso2 === pallet.countryIso2) {
      score += w.SAME_COUNTRY_ZONE;
      reasons.push(`Target ${pallet.countryIso2} country zone`);
    }

    if (pallet.clientId && slot.neighborClients.includes(pallet.clientId)) {
      score += w.SAME_CLIENT;
      reasons.push('Same client in block');
    }

    if (pallet.containerOrderId && slot.neighborContainers.includes(pallet.containerOrderId)) {
      score += w.SAME_CONTAINER;
      reasons.push('Same container nearby');
    }

    if (pallet.jobNo && slot.neighborJobs.includes(pallet.jobNo)) {
      score += w.SAME_JOB;
      reasons.push('Same job nearby');
    }

    if (pallet.countryIso2 && slot.neighborCountries.includes(pallet.countryIso2)) {
      score += Math.round(w.NEAR_RELATED * 0.6);
      reasons.push('Adjacent country stock');
    }

    if (pallet.bayPosition) {
      const dist = Math.hypot(slot.x - pallet.bayPosition.x, slot.y - pallet.bayPosition.y);
      const bayBonus = Math.max(0, Math.round(w.NEAR_BAY - dist * 0.3));
      if (bayBonus > 0) {
        score += bayBonus;
        reasons.push('Short distance from bay');
      }
    }

    if (slot.type === 'OVERFLOW') {
      reasons.push('Overflow fallback');
    }

    return {
      locationId: slot.locationId,
      code: slot.code,
      score,
      reasons: reasons.length > 0 ? reasons : ['Available normal slot'],
    };
  });

  scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  return scored.slice(0, topN);
}

export interface RearrangePalletInput {
  palletId: string;
  lpn: string;
  locationId: string;
  locationCode: string;
  currentZoneCountry: string | null;
  countryIso2: string | null;
  isMixed: boolean;
  totalCartons: number;
}

export interface RearrangeSlotInput {
  locationId: string;
  code: string;
  zoneCountryIso2: string | null;
  isEmpty: boolean;
  type: string;
  status: string;
}

export interface PlannedMoveTask {
  sequence: number;
  kind: 'SPLIT_MIXED' | 'MOVE_TO_ZONE';
  palletId: string;
  lpn: string;
  countryIso2: string | null;
  fromLocationId: string;
  fromCode: string;
  toLocationId: string | null;
  toCode: string | null;
  estimatedMinutes: number;
  note: string;
}

export interface RearrangementPlanResult {
  beforeAlignmentPct: number;
  afterAlignmentPct: number;
  mixedPalletsToSplit: number;
  plannedMoves: number;
  estimatedTotalMinutes: number;
  tasks: PlannedMoveTask[];
}

/**
 * Generates a country-wise re-arrangement plan:
 * 1. Surfaces mixed pallets at the top as SPLIT_MIXED tasks.
 * 2. Assigns each out-of-zone pallet to the first available target-country slot.
 */
export function buildCountryRearrangementPlan(
  pallets: RearrangePalletInput[],
  slots: RearrangeSlotInput[],
): RearrangementPlanResult {
  const activePallets = pallets.filter((p) => p.countryIso2 || p.isMixed);
  const total = activePallets.length;
  if (total === 0) {
    return {
      beforeAlignmentPct: 100,
      afterAlignmentPct: 100,
      mixedPalletsToSplit: 0,
      plannedMoves: 0,
      estimatedTotalMinutes: 0,
      tasks: [],
    };
  }

  const alignedBefore = activePallets.filter(
    (p) => !p.isMixed && p.countryIso2 && p.currentZoneCountry === p.countryIso2,
  ).length;

  const tasks: PlannedMoveTask[] = [];
  let seq = 1;

  // 1. Flag mixed pallets first
  const mixed = activePallets.filter((p) => p.isMixed);
  for (const p of mixed) {
    tasks.push({
      sequence: seq++,
      kind: 'SPLIT_MIXED',
      palletId: p.palletId,
      lpn: p.lpn,
      countryIso2: p.countryIso2,
      fromLocationId: p.locationId,
      fromCode: p.locationCode,
      toLocationId: null,
      toCode: null,
      estimatedMinutes: 10,
      note: 'Split mixed client/country pallet before moving',
    });
  }

  // 2. Pool of free target slots by country (include freed slots from moving pallets too)
  const freeByCountry = new Map<string, RearrangeSlotInput[]>();
  for (const s of slots) {
    if (s.isEmpty && s.status === 'ACTIVE' && s.type === 'NORMAL' && s.zoneCountryIso2) {
      const list = freeByCountry.get(s.zoneCountryIso2) ?? [];
      list.push(s);
      freeByCountry.set(s.zoneCountryIso2, list);
    }
  }
  for (const list of freeByCountry.values()) {
    list.sort((a, b) => a.code.localeCompare(b.code));
  }

  let newlyAligned = 0;
  const misplaced = activePallets.filter(
    (p) => !p.isMixed && p.countryIso2 && p.currentZoneCountry !== p.countryIso2,
  );

  for (const p of misplaced) {
    const country = p.countryIso2!;
    const pool = freeByCountry.get(country);
    const target = pool?.shift();
    if (target) {
      newlyAligned++;
      tasks.push({
        sequence: seq++,
        kind: 'MOVE_TO_ZONE',
        palletId: p.palletId,
        lpn: p.lpn,
        countryIso2: country,
        fromLocationId: p.locationId,
        fromCode: p.locationCode,
        toLocationId: target.locationId,
        toCode: target.code,
        estimatedMinutes: 4,
        note: `Relocate to ${country} zone`,
      });
      // Source slot becomes available if it belongs to a country zone
      if (p.currentZoneCountry) {
        const srcPool = freeByCountry.get(p.currentZoneCountry) ?? [];
        srcPool.push({
          locationId: p.locationId,
          code: p.locationCode,
          zoneCountryIso2: p.currentZoneCountry,
          isEmpty: true,
          type: 'NORMAL',
          status: 'ACTIVE',
        });
        freeByCountry.set(p.currentZoneCountry, srcPool);
      }
    }
  }

  const beforeAlignmentPct = Math.round((alignedBefore / total) * 100);
  const afterAlignmentPct = Math.round(((alignedBefore + newlyAligned) / total) * 100);
  const estimatedTotalMinutes = tasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);

  return {
    beforeAlignmentPct,
    afterAlignmentPct,
    mixedPalletsToSplit: mixed.length,
    plannedMoves: tasks.length,
    estimatedTotalMinutes,
    tasks,
  };
}
