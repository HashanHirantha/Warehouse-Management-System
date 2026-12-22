import { z } from 'zod';
import {
  BAY_ACTIVITIES,
  BAY_STATUSES,
  COUNT_LOCATION_STATUSES,
  ELEMENT_TYPES,
  LOCATION_STATUSES,
  NUMBERING_DIRECTIONS,
  USER_ROLES,
  WALL_EDGES,
} from './constants.js';

export const loginSchema = z.object({
  username: z.string().trim().min(2).max(40),
  pin: z.string().trim().min(4).max(16),
});

export const createWarehouseSchema = z.object({
  code: z.string().trim().min(2).max(16).toUpperCase(),
  name: z.string().trim().min(2).max(80),
  address: z.string().trim().max(200).optional().default(''),
  widthM: z.number().min(5).max(300).default(40),
  lengthM: z.number().min(5).max(300).default(28),
  defaultPalletWM: z.number().min(0.6).max(2.5).default(1.2),
  defaultPalletLM: z.number().min(0.6).max(2.5).default(1.0),
});

export const numberingConfigSchema = z.object({
  startRow: z.number().int().min(1).default(1),
  startCol: z.number().int().min(1).default(1),
  direction: z.enum(NUMBERING_DIRECTIONS).default('LTR'),
  rowStyle: z.enum(['NUM', 'ALPHA']).default('NUM'),
  pad: z.number().int().min(1).max(3).default(2),
});

export const elementConfigSchema = z
  .object({
    // Storage elements
    rows: z.number().int().min(1).max(50).optional(),
    cols: z.number().int().min(1).max(50).optional(),
    levels: z.number().int().min(1).max(10).optional(),
    slotW: z.number().min(0.5).max(5).optional(),
    slotL: z.number().min(0.5).max(5).optional(),
    gap: z.number().min(0).max(2).optional(),
    numbering: numberingConfigSchema.optional(),
    blockedCells: z.array(z.string()).optional(), // ["row-col", ...]
    zoneId: z.string().nullable().optional(),
    // Unified Bay (Receiving & Sending)
    wallEdge: z.enum(WALL_EDGES).optional(),
    linkedStagingKey: z.string().nullable().optional(),
    bayStatus: z.enum(BAY_STATUSES).optional(),
  })
  .passthrough();

export const layoutElementInputSchema = z.object({
  stableKey: z.string().min(1).max(64),
  type: z.enum(ELEMENT_TYPES),
  name: z.string().trim().min(1).max(60),
  prefix: z.string().trim().max(16).default(''),
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().min(0.5),
  height: z.number().min(0.5),
  rotation: z.number().min(0).max(360).default(0),
  isStorage: z.boolean().default(false),
  config: elementConfigSchema.default({}),
  style: z.record(z.unknown()).default({}),
});

export const saveLayoutElementsSchema = z.object({
  revision: z.number().int().min(0).optional(),
  notes: z.string().max(300).optional(),
  elements: z.array(layoutElementInputSchema),
});

export const updateBaySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  status: z.enum(BAY_STATUSES).optional(),
  currentActivity: z.enum(BAY_ACTIVITIES).optional(),
  linkedStagingElementKey: z.string().nullable().optional(),
  currentContainerOrderId: z.string().nullable().optional(),
});

export const updateLocationSchema = z.object({
  code: z.string().trim().min(2).max(32).toUpperCase().optional(),
  status: z.enum(LOCATION_STATUSES).optional(),
  capacityPallets: z.number().int().min(1).max(10).optional(),
  zoneId: z.string().nullable().optional(),
});

export const createZoneSchema = z.object({
  warehouseId: z.string().min(1),
  code: z.string().trim().min(1).max(16).toUpperCase(),
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().min(4).max(20),
  purpose: z.enum(['COUNTRY', 'CLIENT', 'CONTAINER', 'GENERAL', 'QUARANTINE']).default('COUNTRY'),
  countryIso2: z.string().length(2).toUpperCase().nullable().optional(),
});

export const createCountSessionSchema = z.object({
  warehouseId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  type: z.enum(['FULL', 'CYCLE', 'ZONE', 'RECOUNT']).default('FULL'),
  blind: z.boolean().default(false),
});

export const countEntryLineSchema = z.object({
  productId: z.string().min(1),
  containerOrderId: z.string().nullable().optional(),
  jobNo: z.string().trim().max(32).nullable().optional(),
  lotCode: z.string().trim().max(40).nullable().optional(),
  bestBefore: z.string().nullable().optional(),
  qtyCartons: z.number().int().min(1).max(10000),
});

export const createCountEntrySchema = z.object({
  clientUuid: z.string().min(4).max(80),
  locationId: z.string().min(1),
  lpn: z.string().trim().max(32).optional(),
  fgPalletNo: z.string().trim().max(32).nullable().optional(),
  source: z.enum(['SCAN', 'OCR', 'MANUAL']).default('SCAN'),
  rawScans: z.array(z.string()).default([]),
  ocrConfidence: z.number().min(0).max(1).nullable().optional(),
  lines: z.array(countEntryLineSchema).min(1),
});

export const updateCountLocationStatusSchema = z.object({
  status: z.enum(COUNT_LOCATION_STATUSES),
});

export const movePalletSchema = z.object({
  toLocationId: z.string().min(1),
  reason: z.string().trim().max(200).optional(),
});

export const splitPalletSchema = z.object({
  lineId: z.string().min(1),
  qtyCartons: z.number().int().min(1),
  targetLocationId: z.string().min(1).optional(),
  targetLpn: z.string().trim().max(32).optional(),
});

export const createProductSchema = z.object({
  itemCode: z.string().trim().min(2).max(32),
  loaderCode: z.string().trim().max(64).optional(),
  description: z.string().trim().min(2).max(160),
  range: z.string().trim().max(80).optional().default(''),
  packConfig: z.string().trim().max(60).optional().default(''),
  netWtKg: z.number().min(0).optional().default(0),
  grossWtKg: z.number().min(0).optional().default(0),
  cartonsPerPallet: z.number().int().min(1).optional().default(80),
  barcodes: z
    .array(
      z.object({
        barcode: z.string().trim().min(6).max(32),
        type: z.enum(['ITF14', 'EAN13', 'QR', 'CODE128']).default('ITF14'),
        level: z.enum(['CARTON', 'UNIT']).default('CARTON'),
      }),
    )
    .default([]),
});

export const createContainerSchema = z.object({
  contNo: z.string().trim().min(3).max(32).toUpperCase(),
  clientName: z.string().trim().min(2).max(80),
  countryIso2: z.string().trim().length(2).toUpperCase(),
  dueDate: z.string().nullable().optional(),
});

export const scanResolveSchema = z.object({
  code: z.string().trim().min(1).max(256),
});

export const ocrFgLabelSchema = z.object({
  rawText: z.string().min(1).max(4000),
});

export const createUserSchema = z.object({
  username: z.string().trim().min(2).max(40).toLowerCase(),
  fullName: z.string().trim().min(2).max(80),
  pin: z.string().trim().min(4).max(16),
  role: z.enum(USER_ROLES).default('COUNTER'),
});

export const createInstantAreaSchema = z.object({
  mode: z.enum(['BLOCK_IN_WAREHOUSE', 'NEW_WAREHOUSE']),
  warehouseId: z.string().optional(),
  // When creating a brand-new external store/area
  warehouseCode: z.string().trim().min(2).max(16).toUpperCase().optional(),
  warehouseName: z.string().trim().min(2).max(80).optional(),
  bayCount: z.number().int().min(0).max(12).default(1),
  // Grid definition for the instant area
  areaName: z.string().trim().min(2).max(60),
  prefix: z.string().trim().min(1).max(12).toUpperCase(),
  areaType: z.enum(['OVERFLOW', 'FLOOR_BLOCK', 'RACK', 'STAGING', 'QUARANTINE']).default('OVERFLOW'),
  rows: z.number().int().min(1).max(30).default(3),
  cols: z.number().int().min(1).max(30).default(5),
  levels: z.number().int().min(1).max(6).default(1),
  countryIso2: z.string().length(2).toUpperCase().nullable().optional(),
});

export const instantAllocateStockSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('NEW_PALLET'),
    targetWarehouseId: z.string().min(1),
    targetElementKey: z.string().optional(),
    targetLocationId: z.string().optional(),
    lpn: z.string().trim().max(32).optional(),
    fgPalletNo: z.string().trim().max(32).nullable().optional(),
    reason: z.string().trim().max(200).optional(),
    lines: z.array(countEntryLineSchema).min(1),
  }),
  z.object({
    mode: z.literal('EXISTING_PALLETS'),
    targetWarehouseId: z.string().min(1),
    targetElementKey: z.string().optional(),
    targetLocationIds: z.array(z.string()).optional(),
    palletIds: z.array(z.string().min(1)).min(1),
    reason: z.string().trim().max(200).optional(),
  }),
]);

export type LayoutElementInput = z.infer<typeof layoutElementInputSchema>;
export type ElementConfig = z.infer<typeof elementConfigSchema>;
export type NumberingConfig = z.infer<typeof numberingConfigSchema>;
export type CreateCountEntryInput = z.infer<typeof createCountEntrySchema>;
export type CreateInstantAreaInput = z.infer<typeof createInstantAreaSchema>;
export type InstantAllocateStockInput = z.infer<typeof instantAllocateStockSchema>;
