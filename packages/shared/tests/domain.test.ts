import { describe, expect, it } from 'vitest';
import {
  buildCountryRearrangementPlan,
  classifyScanCode,
  generateSlotsForElement,
  parseFgLabelText,
  parseLotLabelText,
  suggestStorageSlots,
  validateGs1CheckDigit,
  validateLayoutElements,
} from '../src/index.js';

describe('Basilur barcode & label parsers (real sample fixtures)', () => {
  it('validates real Basilur ITF-14 carton barcodes', () => {
    expect(validateGs1CheckDigit('14792252956541')).toBe(true); // 72881 Magic Fruits
    expect(validateGs1CheckDigit('24792252924851')).toBe(true); // 70940 Russian tin caddy
    expect(validateGs1CheckDigit('14792252956542')).toBe(false);
  });

  it('classifies ITF-14, LPN, Location QR, Loader Product ID, and FG QR payloads', () => {
    expect(classifyScanCode('14792252956541')).toMatchObject({
      type: 'ITF14',
      validCheckDigit: true,
    });
    expect(classifyScanCode('P-000123')).toMatchObject({ type: 'PALLET_LPN', normalized: 'P-000123' });
    expect(classifyScanCode('LOC:FG1:A-03-07')).toMatchObject({
      type: 'LOCATION',
      locationCode: 'A-03-07',
    });
    expect(classifyScanCode('FGPR10BL-30115-00-MC-000-00')).toMatchObject({
      type: 'LOADER_PRODUCT_ID',
    });
    const qr = classifyScanCode('BWMS1|PAL=68134|CONT=RU16-19-26|JOB=48|PRD=70290-01|QTY=98');
    expect(qr.type).toBe('FG_QR');
    expect(qr.fgData?.palletNo).toBe('68134');
    expect(qr.fgData?.countryIso2).toBe('RU');
    expect(qr.fgData?.qty).toBe(98);
  });

  it('parses OCR text from sample Finish Good label (QA/DOC/025)', () => {
    const sampleOcr = `
      Finish Good Product Identification Label      QA/DOC/025
      Date : 2026-12-02
      Time : 18:52
      Pallet No : 68134
      Cont#        Job#   Product     Qty
      RU16-19-26   48     70290-01    98
    `;
    const parsed = parseFgLabelText(sampleOcr);
    expect(parsed.palletNo).toBe('68134');
    expect(parsed.contNo).toBe('RU16-19-26');
    expect(parsed.countryIso2).toBe('RU');
    expect(parsed.jobNo).toBe('48');
    expect(parsed.productCode).toBe('70290-01');
    expect(parsed.qty).toBe(98);
    expect(parsed.confidence).toBe(1);
  });

  it('parses best-before stamps and flags expired 2023 stock', () => {
    const refDate = new Date('2026-12-17T00:00:00Z');
    expect(parseLotLabelText('B-BEFORE 10-10-2028 PL32425-3', refDate)).toMatchObject({
      bestBefore: '2028-10-10',
      lotCode: 'PL32425-3',
      isExpired: false,
    });
    expect(parseLotLabelText('B-BEFORE 28-06-2023 PL31326-9', refDate)).toMatchObject({
      bestBefore: '2023-06-28',
      lotCode: 'PL31326-9',
      isExpired: true,
    });
    expect(parseLotLabelText('10.10.2026 10.10.2030 RU150826.4', refDate)).toMatchObject({
      mfgDate: '2026-10-10',
      bestBefore: '2030-10-10',
      lotCode: 'RU150826.4',
      isExpired: false,
    });
  });
});

describe('Warehouse layout generator & validator', () => {
  it('generates 120 slots for a 6x10x2 floor block', () => {
    const slots = generateSlotsForElement({
      stableKey: 'blk-a',
      type: 'FLOOR_BLOCK',
      name: 'Block A',
      prefix: 'A',
      x: 2,
      y: 6,
      width: 12,
      height: 6,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 6,
        cols: 10,
        levels: 2,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: {},
    });
    expect(slots).toHaveLength(120);
    expect(slots[0].code).toBe('A-01-01-1');
    expect(slots[slots.length - 1].code).toBe('A-06-10-2');
  });

  it('supports SNAKE numbering order', () => {
    const slots = generateSlotsForElement({
      stableKey: 'blk-s',
      type: 'FLOOR_BLOCK',
      name: 'Snake',
      prefix: 'S',
      x: 0,
      y: 0,
      width: 6,
      height: 4,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 2,
        cols: 3,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'SNAKE', rowStyle: 'NUM', pad: 2 },
      },
      style: {},
    });
    expect(slots.map((s) => s.code)).toEqual([
      'S-01-01',
      'S-01-02',
      'S-01-03',
      'S-02-03',
      'S-02-02',
      'S-02-01',
    ]);
  });

  it('prevents removing occupied slots and validates unified dock bays', () => {
    const res = validateLayoutElements(
      [
        {
          stableKey: 'bay-1',
          type: 'DOCK_BAY',
          name: 'BAY 1',
          prefix: 'BAY-1',
          x: 4,
          y: 0,
          width: 4.5,
          height: 1.5,
          rotation: 0,
          isStorage: false,
          config: { wallEdge: 'N' },
          style: {},
        },
      ],
      new Set(['A-01-01']),
    );
    expect(res.valid).toBe(false);
    expect(res.totalBays).toBe(1);
    expect(res.issues.some((i) => i.code === 'OCCUPIED_SLOT_REMOVED')).toBe(true);
  });
});

describe('Smart allocation & country-wise rearrangement planner', () => {
  it('ranks same-country & same-container slots highest', () => {
    const suggestions = suggestStorageSlots(
      [
        {
          locationId: 'l1',
          code: 'B-01-01',
          elementStableKey: 'b',
          zoneId: 'z-us',
          zoneCountryIso2: 'US',
          type: 'NORMAL',
          status: 'ACTIVE',
          capacityPallets: 1,
          occupiedPallets: 0,
          isReserved: false,
          x: 20,
          y: 10,
          neighborCountries: ['US'],
          neighborClients: [],
          neighborContainers: [],
          neighborJobs: [],
        },
        {
          locationId: 'l2',
          code: 'A-01-02',
          elementStableKey: 'a',
          zoneId: 'z-ru',
          zoneCountryIso2: 'RU',
          type: 'NORMAL',
          status: 'ACTIVE',
          capacityPallets: 1,
          occupiedPallets: 0,
          isReserved: false,
          x: 4,
          y: 6,
          neighborCountries: ['RU'],
          neighborClients: ['c-ru'],
          neighborContainers: ['cont-ru'],
          neighborJobs: ['48'],
        },
      ],
      { countryIso2: 'RU', clientId: 'c-ru', containerOrderId: 'cont-ru', jobNo: '48' },
    );
    expect(suggestions[0].code).toBe('A-01-02');
    expect(suggestions[0].score).toBeGreaterThan(suggestions[1].score);
  });

  it('flags mixed pallets first and increases country alignment', () => {
    const plan = buildCountryRearrangementPlan(
      [
        {
          palletId: 'p1',
          lpn: 'P-000118',
          locationId: 's1',
          locationCode: 'B-01-03',
          currentZoneCountry: 'US',
          countryIso2: 'RU',
          isMixed: true,
          totalCartons: 60,
        },
        {
          palletId: 'p2',
          lpn: 'P-000123',
          locationId: 's2',
          locationCode: 'B-04-02',
          currentZoneCountry: 'US',
          countryIso2: 'RU',
          isMixed: false,
          totalCartons: 98,
        },
      ],
      [
        {
          locationId: 's3',
          code: 'A-02-05',
          zoneCountryIso2: 'RU',
          isEmpty: true,
          type: 'NORMAL',
          status: 'ACTIVE',
        },
      ],
    );
    expect(plan.mixedPalletsToSplit).toBe(1);
    expect(plan.tasks[0].kind).toBe('SPLIT_MIXED');
    expect(plan.tasks[1]).toMatchObject({ kind: 'MOVE_TO_ZONE', toCode: 'A-02-05' });
    expect(plan.afterAlignmentPct).toBeGreaterThan(plan.beforeAlignmentPct);
  });
});
