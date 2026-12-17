export type ScanClassificationType =
  | 'LOCATION'
  | 'PALLET_LPN'
  | 'FG_QR'
  | 'ITF14'
  | 'EAN13'
  | 'LOADER_PRODUCT_ID'
  | 'UNKNOWN';

export interface ParsedFgLabel {
  palletNo: string | null;
  contNo: string | null;
  countryIso2: string | null;
  jobNo: string | null;
  productCode: string | null;
  qty: number | null;
  date: string | null;
  time: string | null;
  confidence: number;
}

export interface ParsedLotLabel {
  mfgDate: string | null;
  bestBefore: string | null;
  lotCode: string | null;
  countryHint: string | null;
  isExpired: boolean;
}

export interface ScanClassification {
  type: ScanClassificationType;
  normalized: string;
  validCheckDigit?: boolean;
  fgData?: ParsedFgLabel;
  locationCode?: string;
}

/**
 * GS1 Mod-10 check digit validation for GTIN-13 (EAN-13) and GTIN-14 (ITF-14).
 */
export function validateGs1CheckDigit(code: string): boolean {
  if (!/^\d{13,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Working right to left from the digit before check: odd positions ×3, even ×1
  for (let i = digits.length - 1, pos = 1; i >= 0; i--, pos++) {
    sum += digits[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return check === expected;
}

/**
 * Extract 2-letter destination country ISO code from Basilur Cont# (e.g. RU16-19-26 -> RU).
 */
export function extractCountryFromContNo(contNo: string | null | undefined): string | null {
  if (!contNo) return null;
  const match = contNo.trim().toUpperCase().match(/^([A-Z]{2})\d/);
  return match ? match[1] : null;
}

/**
 * Parse Basilur Finish Good QR format:
 * BWMS1|PAL=68134|CONT=RU16-19-26|JOB=48|PRD=70290-01|QTY=98|DT=2026-12-02T18:52
 */
export function parseFgQrPayload(raw: string): ParsedFgLabel | null {
  if (!raw.startsWith('BWMS1|')) return null;
  const map: Record<string, string> = {};
  for (const part of raw.slice(6).split('|')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).toUpperCase()] = part.slice(idx + 1).trim();
    }
  }
  const contNo = map.CONT ?? null;
  const dt = map.DT ?? '';
  const [date, time] = dt.includes('T') ? dt.split('T') : [dt || null, null];
  return {
    palletNo: map.PAL ?? null,
    contNo,
    countryIso2: extractCountryFromContNo(contNo),
    jobNo: map.JOB ?? null,
    productCode: map.PRD ?? null,
    qty: map.QTY ? Number.parseInt(map.QTY, 10) || null : null,
    date: date || null,
    time: time || null,
    confidence: 1.0,
  };
}

/**
 * Classify any raw scanned string (camera or hardware keyboard-wedge scanner).
 */
export function classifyScanCode(rawInput: string): ScanClassification {
  const code = rawInput.trim();
  if (!code) return { type: 'UNKNOWN', normalized: '' };

  if (code.startsWith('BWMS1|')) {
    const fgData = parseFgQrPayload(code);
    if (fgData) {
      return { type: 'FG_QR', normalized: code, fgData };
    }
  }

  if (code.toUpperCase().startsWith('LOC:')) {
    const parts = code.split(':');
    const locationCode = (parts[parts.length - 1] ?? '').toUpperCase();
    return { type: 'LOCATION', normalized: code.toUpperCase(), locationCode };
  }

  if (/^P-\d{4,8}$/i.test(code)) {
    return { type: 'PALLET_LPN', normalized: code.toUpperCase() };
  }

  if (/^\d{14}$/.test(code)) {
    return {
      type: 'ITF14',
      normalized: code,
      validCheckDigit: validateGs1CheckDigit(code),
    };
  }

  if (/^\d{13}$/.test(code)) {
    return {
      type: 'EAN13',
      normalized: code,
      validCheckDigit: validateGs1CheckDigit(code),
    };
  }

  if (/^FG[A-Z0-9-]{6,}$/i.test(code)) {
    return { type: 'LOADER_PRODUCT_ID', normalized: code.toUpperCase() };
  }

  return { type: 'UNKNOWN', normalized: code };
}

/**
 * Parse OCR text from Basilur "Finish Good Product Identification Label" (QA/DOC/025).
 * Example:
 *   Date : 2026-12-02
 *   Time : 18:52
 *   Pallet No : 68134
 *   Cont#        Job#   Product     Qty
 *   RU16-19-26   48     70290-01    98
 */
export function parseFgLabelText(rawText: string): ParsedFgLabel {
  const text = rawText.replace(/\r/g, '\n');

  const palletMatch = text.match(/Pallet\s*No\s*[:#-]?\s*(\d{3,10})/i);
  const dateMatch = text.match(/Date\s*[:#-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4})/i);
  const timeMatch = text.match(/Time\s*[:#-]?\s*(\d{2}:\d{2})/i);

  // Main detail row: RU16-19-26  48  70290-01  98
  const lineMatch = text.match(
    /([A-Z]{2}\d{1,3}-\d{1,3}-\d{2})\s+(\d{1,6})\s+(\d{5}(?:-\d{2})?)\s+(\d{1,5})/i,
  );

  const contNo = lineMatch ? lineMatch[1].toUpperCase() : null;
  const jobNo = lineMatch ? lineMatch[2] : null;
  const productCode = lineMatch ? lineMatch[3] : null;
  const qty = lineMatch ? Number.parseInt(lineMatch[4], 10) : null;
  const palletNo = palletMatch ? palletMatch[1] : null;

  const foundCount = [palletNo, contNo, jobNo, productCode, qty].filter((v) => v !== null).length;
  const confidence = Number((foundCount / 5).toFixed(2));

  return {
    palletNo,
    contNo,
    countryIso2: extractCountryFromContNo(contNo),
    jobNo,
    productCode,
    qty,
    date: dateMatch ? dateMatch[1] : null,
    time: timeMatch ? timeMatch[1] : null,
    confidence,
  };
}

function normalizeDdMmYyyy(raw: string): string | null {
  const m = raw.match(/^(\d{2})[.-](\d{2})[.-](\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Parse Basilur carton batch & best-before stamps/labels:
 *  - "B-BEFORE 10-10-2028 PL32425-3"
 *  - "10.10.2026 10.10.2030 RU150826.4"
 */
export function parseLotLabelText(rawText: string, now: Date = new Date()): ParsedLotLabel {
  const dates = Array.from(rawText.matchAll(/\b(\d{2}[.-]\d{2}[.-]\d{4})\b/g))
    .map((m) => normalizeDdMmYyyy(m[1]))
    .filter((d): d is string => Boolean(d));

  let mfgDate: string | null = null;
  let bestBefore: string | null = null;

  if (dates.length >= 2) {
    mfgDate = dates[0];
    bestBefore = dates[1];
  } else if (dates.length === 1) {
    bestBefore = dates[0];
  }

  const lotMatch = rawText.match(/\b((?:PL|RU|US|DE|GB|EU|JP|AU)[A-Z0-9.-]{4,})\b/i);
  const lotCode = lotMatch ? lotMatch[1].toUpperCase() : null;
  const countryHint =
    lotCode && !lotCode.startsWith('PL3') ? extractCountryFromContNo(lotCode) : null;

  const isExpired = bestBefore ? new Date(bestBefore) < now : false;

  return {
    mfgDate,
    bestBefore,
    lotCode,
    countryHint,
    isExpired,
  };
}
