export const USER_ROLES = ['ADMIN', 'SUPERVISOR', 'COUNTER', 'VIEWER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ELEMENT_TYPES = [
  'FLOOR_BLOCK',
  'RACK',
  'STAGING',
  'OVERFLOW',
  'QUARANTINE',
  'DOCK_BAY',
  'WALL',
  'PILLAR',
  'DOOR',
  'PATH',
  'WALKWAY',
  'OFFICE',
  'RESTRICTED',
  'LABEL',
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const STORAGE_ELEMENT_TYPES: ReadonlySet<ElementType> = new Set([
  'FLOOR_BLOCK',
  'RACK',
  'STAGING',
  'OVERFLOW',
  'QUARANTINE',
]);

export const OBSTACLE_ELEMENT_TYPES: ReadonlySet<ElementType> = new Set([
  'DOCK_BAY',
  'WALL',
  'PILLAR',
  'DOOR',
  'PATH',
  'WALKWAY',
  'OFFICE',
  'RESTRICTED',
]);

export const WALL_EDGES = ['N', 'S', 'E', 'W', 'INTERIOR'] as const;
export type WallEdge = (typeof WALL_EDGES)[number];

export const BAY_STATUSES = ['ACTIVE', 'BUSY', 'MAINTENANCE', 'BLOCKED', 'RETIRED'] as const;
export type BayStatus = (typeof BAY_STATUSES)[number];

export const BAY_ACTIVITIES = ['IDLE', 'RECEIVING', 'SENDING'] as const;
export type BayActivity = (typeof BAY_ACTIVITIES)[number];

export const LOCATION_STATUSES = ['ACTIVE', 'BLOCKED', 'RETIRED'] as const;
export type LocationStatus = (typeof LOCATION_STATUSES)[number];

export const LOCATION_TYPES = ['NORMAL', 'STAGING', 'OVERFLOW', 'QUARANTINE', 'DISPATCH'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const PALLET_STATUSES = [
  'EXPECTED',
  'RECEIVED',
  'STORED',
  'RESERVED',
  'STAGED',
  'LOADED',
  'DISPATCHED',
  'EMPTY',
  'QUARANTINE',
] as const;
export type PalletStatus = (typeof PALLET_STATUSES)[number];

export const COUNT_SESSION_STATUSES = ['DRAFT', 'ACTIVE', 'REVIEW', 'FINALIZED', 'CANCELLED'] as const;
export type CountSessionStatus = (typeof COUNT_SESSION_STATUSES)[number];

export const COUNT_LOCATION_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE', 'EMPTY', 'RECOUNT'] as const;
export type CountLocationStatusType = (typeof COUNT_LOCATION_STATUSES)[number];

export const NUMBERING_DIRECTIONS = ['LTR', 'RTL', 'SNAKE'] as const;
export type NumberingDirection = (typeof NUMBERING_DIRECTIONS)[number];

export const DEFAULT_ALLOCATION_WEIGHTS = {
  SAME_COUNTRY_ZONE: 40,
  SAME_CLIENT: 25,
  SAME_CONTAINER: 20,
  SAME_JOB: 10,
  NEAR_RELATED: 15,
  NEAR_BAY: 10,
  FEFO: 5,
} as const;

export const COUNTRY_COLORS: Record<string, { name: string; color: string; bg: string }> = {
  RU: { name: 'Russia', color: '#10B981', bg: '#DCFCE7' },
  US: { name: 'USA', color: '#3B82F6', bg: '#DBEAFE' },
  DE: { name: 'Germany', color: '#F59E0B', bg: '#FEF3C7' },
  PL: { name: 'Poland', color: '#8B5CF6', bg: '#EDE9FE' },
  GB: { name: 'United Kingdom', color: '#0EA5E9', bg: '#E0F2FE' },
  JP: { name: 'Japan', color: '#EC4899', bg: '#FCE7F3' },
  AU: { name: 'Australia', color: '#14B8A6', bg: '#CCFBF1' },
};

export const REALTIME_EVENTS = {
  COUNT_ENTRY_CREATED: 'count.entry.created',
  COUNT_ENTRY_VOIDED: 'count.entry.voided',
  COUNT_LOCATION_STATUS: 'count.location.status',
  COUNT_EXCEPTION_RAISED: 'count.exception.raised',
  COUNT_SESSION_PROGRESS: 'count.session.progress',
  STOCK_CHANGED: 'stock.changed',
  LAYOUT_PUBLISHED: 'layout.published',
  BAY_STATUS_CHANGED: 'bay.status.changed',
  TASK_UPDATED: 'task.updated',
} as const;
