import { Router } from 'express';
import {
  createWarehouseSchema,
  createZoneSchema,
  generateSlotsForElement,
  REALTIME_EVENTS,
  saveLayoutElementsSchema,
  updateBaySchema,
  updateLocationSchema,
  validateLayoutElements,
  type LayoutElementInput,
} from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, asyncHandler, param } from '../../middleware/errorHandler.js';
import { emitRealtime } from '../../realtime/socket.js';

export const layoutRouter = Router();

function serializeElement(el: {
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
  configJson: string;
  styleJson: string;
}) {
  return {
    id: el.id,
    stableKey: el.stableKey,
    type: el.type,
    name: el.name,
    prefix: el.prefix,
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    isStorage: el.isStorage,
    config: JSON.parse(el.configJson || '{}'),
    style: JSON.parse(el.styleJson || '{}'),
  };
}

// ── Warehouses ────────────────────────────────────────────────────────────────

layoutRouter.get(
  '/warehouses',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const warehouses = await prisma.warehouse.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      include: {
        _count: {
          select: {
            locations: { where: { status: { not: 'RETIRED' } } },
            dockBays: { where: { status: { not: 'RETIRED' } } },
          },
        },
        layoutVersions: {
          where: { status: 'PUBLISHED' },
          orderBy: { versionNo: 'desc' },
          take: 1,
          select: { id: true, versionNo: true, publishedAt: true },
        },
      },
    });
    res.json({ warehouses });
  }),
);

layoutRouter.post(
  '/warehouses',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createWarehouseSchema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      const wh = await tx.warehouse.create({ data: body });
      // Create an initial draft v1 with 1 default unified bay so designer opens ready
      const draft = await tx.layoutVersion.create({
        data: {
          warehouseId: wh.id,
          versionNo: 1,
          status: 'DRAFT',
          notes: 'Initial draft layout',
          createdById: req.user?.id,
          elements: {
            create: [
              {
                stableKey: 'bay-1',
                type: 'DOCK_BAY',
                name: 'BAY 1',
                prefix: 'BAY-1',
                x: Math.round(body.widthM / 2 - 2.5),
                y: 0.4,
                width: 5,
                height: 1.4,
                isStorage: false,
                configJson: JSON.stringify({ wallEdge: 'N', bayStatus: 'ACTIVE' }),
                styleJson: '{}',
              },
            ],
          },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: req.user?.id,
          action: 'WAREHOUSE_CREATED',
          entity: 'Warehouse',
          entityId: wh.id,
          afterJson: JSON.stringify(wh),
        },
      });
      return { warehouse: wh, draftVersionId: draft.id };
    });
    res.status(201).json(created);
  }),
);

// ── Zones ─────────────────────────────────────────────────────────────────────

layoutRouter.get(
  '/warehouses/:warehouseId/zones',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    const zones = await prisma.zone.findMany({
      where: { warehouseId, isActive: true },
      orderBy: { code: 'asc' },
    });
    res.json({ zones });
  }),
);

layoutRouter.post(
  '/zones',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createZoneSchema.parse(req.body);
    const zone = await prisma.zone.create({ data: body });
    res.status(201).json({ zone });
  }),
);

// ── Layout Versions (Draft -> Validate -> Publish) ────────────────────────────

layoutRouter.get(
  '/warehouses/:warehouseId/layouts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    const versions = await prisma.layoutVersion.findMany({
      where: { warehouseId },
      orderBy: { versionNo: 'desc' },
      include: { _count: { select: { elements: true } } },
    });
    res.json({ versions });
  }),
);

layoutRouter.post(
  '/warehouses/:warehouseId/layouts/draft',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    // Reuse existing DRAFT if one already exists
    const existingDraft = await prisma.layoutVersion.findFirst({
      where: { warehouseId, status: 'DRAFT' },
      include: { elements: true },
    });
    if (existingDraft) {
      res.json({
        layout: {
          ...existingDraft,
          elements: existingDraft.elements.map(serializeElement),
        },
      });
      return;
    }

    const latest = await prisma.layoutVersion.findFirst({
      where: { warehouseId },
      orderBy: { versionNo: 'desc' },
      include: { elements: true },
    });

    const nextVersionNo = (latest?.versionNo ?? 0) + 1;
    const draft = await prisma.layoutVersion.create({
      data: {
        warehouseId,
        versionNo: nextVersionNo,
        status: 'DRAFT',
        notes: latest ? `Draft based on v${latest.versionNo}` : 'Initial draft',
        createdById: req.user?.id,
        elements: {
          create: (latest?.elements ?? []).map((el) => ({
            stableKey: el.stableKey,
            type: el.type,
            name: el.name,
            prefix: el.prefix,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotation: el.rotation,
            isStorage: el.isStorage,
            configJson: el.configJson,
            styleJson: el.styleJson,
          })),
        },
      },
      include: { elements: true },
    });

    res.status(201).json({
      layout: {
        ...draft,
        elements: draft.elements.map(serializeElement),
      },
    });
  }),
);

layoutRouter.get(
  '/layouts/:layoutId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const layout = await prisma.layoutVersion.findUnique({
      where: { id: param(req, 'layoutId') },
      include: { elements: true, warehouse: true },
    });
    if (!layout) throw new AppError(404, 'Layout version not found', 'NOT_FOUND');
    res.json({
      layout: {
        ...layout,
        elements: layout.elements.map(serializeElement),
      },
    });
  }),
);

layoutRouter.put(
  '/layouts/:layoutId/elements',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = saveLayoutElementsSchema.parse(req.body);
    const layout = await prisma.layoutVersion.findUnique({ where: { id: param(req, 'layoutId') } });
    if (!layout) throw new AppError(404, 'Layout not found', 'NOT_FOUND');
    if (layout.status !== 'DRAFT') {
      throw new AppError(409, 'Only DRAFT layouts can be edited. Create a new draft first.', 'NOT_DRAFT');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.layoutElement.deleteMany({ where: { layoutVersionId: layout.id } });
      for (const el of body.elements) {
        await tx.layoutElement.create({
          data: {
            layoutVersionId: layout.id,
            stableKey: el.stableKey,
            type: el.type,
            name: el.name,
            prefix: el.prefix,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotation: el.rotation,
            isStorage: el.isStorage,
            configJson: JSON.stringify(el.config ?? {}),
            styleJson: JSON.stringify(el.style ?? {}),
          },
        });
      }
      return tx.layoutVersion.update({
        where: { id: layout.id },
        data: {
          revision: { increment: 1 },
          notes: body.notes ?? layout.notes,
        },
        include: { elements: true },
      });
    });

    res.json({
      layout: {
        ...updated,
        elements: updated.elements.map(serializeElement),
      },
    });
  }),
);

async function getValidationContext(warehouseId: string) {
  const occupiedLocations = await prisma.location.findMany({
    where: {
      warehouseId,
      pallets: { some: { status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] } } },
    },
    select: { code: true },
  });
  const busyBays = await prisma.dockBay.findMany({
    where: {
      warehouseId,
      status: { not: 'RETIRED' },
      OR: [{ currentContainerOrderId: { not: null } }, { currentActivity: { not: 'IDLE' } }],
    },
    select: { elementStableKey: true },
  });
  return {
    occupiedCodes: new Set(occupiedLocations.map((l) => l.code)),
    activeBayKeys: new Set(busyBays.map((b) => b.elementStableKey)),
  };
}

layoutRouter.post(
  '/layouts/:layoutId/validate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const layout = await prisma.layoutVersion.findUnique({
      where: { id: param(req, 'layoutId') },
      include: { elements: true },
    });
    if (!layout) throw new AppError(404, 'Layout not found', 'NOT_FOUND');

    const elements: LayoutElementInput[] = layout.elements.map((e) => ({
      stableKey: e.stableKey,
      type: e.type as LayoutElementInput['type'],
      name: e.name,
      prefix: e.prefix,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      rotation: e.rotation,
      isStorage: e.isStorage,
      config: JSON.parse(e.configJson || '{}'),
      style: JSON.parse(e.styleJson || '{}'),
    }));

    const ctx = await getValidationContext(layout.warehouseId);
    const result = validateLayoutElements(elements, ctx.occupiedCodes, ctx.activeBayKeys);
    res.json(result);
  }),
);

layoutRouter.post(
  '/layouts/:layoutId/publish',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const layout = await prisma.layoutVersion.findUnique({
      where: { id: param(req, 'layoutId') },
      include: { elements: true },
    });
    if (!layout) throw new AppError(404, 'Layout not found', 'NOT_FOUND');
    if (layout.status !== 'DRAFT') {
      throw new AppError(409, 'Layout is already published or archived', 'NOT_DRAFT');
    }

    const elements: LayoutElementInput[] = layout.elements.map((e) => ({
      stableKey: e.stableKey,
      type: e.type as LayoutElementInput['type'],
      name: e.name,
      prefix: e.prefix,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      rotation: e.rotation,
      isStorage: e.isStorage,
      config: JSON.parse(e.configJson || '{}'),
      style: JSON.parse(e.styleJson || '{}'),
    }));

    const ctx = await getValidationContext(layout.warehouseId);
    const validation = validateLayoutElements(elements, ctx.occupiedCodes, ctx.activeBayKeys);
    if (!validation.valid) {
      throw new AppError(422, 'Layout validation failed', 'LAYOUT_INVALID', validation.issues);
    }

    const result = await prisma.$transaction(async (tx) => {
      // Archive previous published versions
      await tx.layoutVersion.updateMany({
        where: { warehouseId: layout.warehouseId, status: 'PUBLISHED' },
        data: { status: 'ARCHIVED' },
      });

      const published = await tx.layoutVersion.update({
        where: { id: layout.id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });

      // Sync operational Location rows (preserving permanent IDs by code!)
      const generatedSlots = elements.flatMap((el) => generateSlotsForElement(el));
      const newCodes = new Set(generatedSlots.map((s) => s.code));

      for (const s of generatedSlots) {
        await tx.location.upsert({
          where: { warehouseId_code: { warehouseId: layout.warehouseId, code: s.code } },
          update: {
            elementStableKey: s.elementStableKey,
            zoneId: s.zoneId,
            row: s.row,
            col: s.col,
            level: s.level,
            type: s.type,
            status: s.status,
            x: s.x,
            y: s.y,
            w: s.w,
            h: s.h,
            lastVersion: null,
          },
          create: {
            warehouseId: layout.warehouseId,
            elementStableKey: s.elementStableKey,
            zoneId: s.zoneId,
            code: s.code,
            row: s.row,
            col: s.col,
            level: s.level,
            type: s.type,
            status: s.status,
            x: s.x,
            y: s.y,
            w: s.w,
            h: s.h,
            firstVersion: layout.versionNo,
          },
        });
      }

      // Retire empty locations removed in this version
      const existingLocs = await tx.location.findMany({
        where: { warehouseId: layout.warehouseId, status: { not: 'RETIRED' } },
      });
      for (const loc of existingLocs) {
        if (!newCodes.has(loc.code)) {
          await tx.location.update({
            where: { id: loc.id },
            data: { status: 'RETIRED', lastVersion: layout.versionNo },
          });
        }
      }

      // Sync Unified Dock Bays (Add / Update / Retire!)
      const bayEls = elements.filter((e) => e.type === 'DOCK_BAY');
      const activeKeys = new Set(bayEls.map((b) => b.stableKey));

      for (const b of bayEls) {
        await tx.dockBay.upsert({
          where: {
            warehouseId_elementStableKey: {
              warehouseId: layout.warehouseId,
              elementStableKey: b.stableKey,
            },
          },
          update: {
            code: (b.prefix || b.name).toUpperCase(),
            name: b.name,
            wallEdge: b.config.wallEdge ?? 'N',
            widthM: Number(Math.max(b.width, b.height).toFixed(2)),
            linkedStagingElementKey: b.config.linkedStagingKey ?? null,
            status: b.config.bayStatus === 'RETIRED' ? 'ACTIVE' : b.config.bayStatus ?? 'ACTIVE',
            lastVersion: null,
          },
          create: {
            warehouseId: layout.warehouseId,
            elementStableKey: b.stableKey,
            code: (b.prefix || b.name).toUpperCase(),
            name: b.name,
            wallEdge: b.config.wallEdge ?? 'N',
            widthM: Number(Math.max(b.width, b.height).toFixed(2)),
            linkedStagingElementKey: b.config.linkedStagingKey ?? null,
            status: b.config.bayStatus ?? 'ACTIVE',
            currentActivity: 'IDLE',
            firstVersion: layout.versionNo,
          },
        });
      }

      // Retire removed bays
      const existingBays = await tx.dockBay.findMany({
        where: { warehouseId: layout.warehouseId, status: { not: 'RETIRED' } },
      });
      for (const eb of existingBays) {
        if (!activeKeys.has(eb.elementStableKey)) {
          await tx.dockBay.update({
            where: { id: eb.id },
            data: { status: 'RETIRED', lastVersion: layout.versionNo },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId: req.user?.id,
          action: 'LAYOUT_PUBLISHED',
          entity: 'LayoutVersion',
          entityId: published.id,
          afterJson: JSON.stringify({
            versionNo: published.versionNo,
            slots: generatedSlots.length,
            bays: bayEls.length,
          }),
        },
      });

      return { published, totalSlots: generatedSlots.length, totalBays: bayEls.length };
    });

    emitRealtime(
      REALTIME_EVENTS.LAYOUT_PUBLISHED,
      { warehouseId: layout.warehouseId, versionNo: layout.versionNo },
      `warehouse:${layout.warehouseId}`,
    );

    res.json(result);
  }),
);

// ── Live Unified Bays ─────────────────────────────────────────────────────────

layoutRouter.get(
  '/warehouses/:warehouseId/bays',
  requireAuth,
  asyncHandler(async (req, res) => {
    const bays = await prisma.dockBay.findMany({
      where: { warehouseId: param(req, 'warehouseId'), status: { not: 'RETIRED' } },
      include: {
        currentContainerOrder: {
          include: { client: true, country: true },
        },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ bays });
  }),
);

layoutRouter.patch(
  '/bays/:bayId',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = updateBaySchema.parse(req.body);
    const updated = await prisma.dockBay.update({
      where: { id: param(req, 'bayId') },
      data: body,
      include: { currentContainerOrder: true },
    });
    emitRealtime(
      REALTIME_EVENTS.BAY_STATUS_CHANGED,
      {
        bayId: updated.id,
        warehouseId: updated.warehouseId,
        status: updated.status,
        currentActivity: updated.currentActivity,
        currentContainerOrderId: updated.currentContainerOrderId,
      },
      `warehouse:${updated.warehouseId}`,
    );
    res.json({ bay: updated });
  }),
);

// ── Unified Map Endpoint (Geometry + Live Occupancy + Bays + Active Count) ────

layoutRouter.get(
  '/warehouses/:warehouseId/map',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;

    const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
    if (!warehouse) throw new AppError(404, 'Warehouse not found', 'NOT_FOUND');

    const published = await prisma.layoutVersion.findFirst({
      where: { warehouseId, status: 'PUBLISHED' },
      orderBy: { versionNo: 'desc' },
      include: { elements: true },
    });

    const zones = await prisma.zone.findMany({
      where: { warehouseId, isActive: true },
      orderBy: { code: 'asc' },
    });

    const bays = await prisma.dockBay.findMany({
      where: { warehouseId, status: { not: 'RETIRED' } },
      include: { currentContainerOrder: { include: { client: true } } },
      orderBy: { code: 'asc' },
    });

    const locations = await prisma.location.findMany({
      where: { warehouseId, status: { not: 'RETIRED' } },
      include: {
        zone: true,
        pallets: {
          where: { status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] } },
          include: {
            lines: {
              include: {
                product: { include: { barcodes: true } },
                containerOrder: { include: { client: true, country: true } },
                lot: true,
              },
            },
          },
        },
        reservations: {
          where: { status: 'ACTIVE', expiresAt: { gt: new Date() } },
        },
      },
      orderBy: [{ elementStableKey: 'asc' }, { row: 'asc' }, { col: 'asc' }, { level: 'asc' }],
    });

    let countStatusByLoc = new Map<
      string,
      { status: string; lockedByName: string | null; lockedById: string | null }
    >();
    if (sessionId) {
      const statuses = await prisma.countLocationStatus.findMany({ where: { sessionId } });
      countStatusByLoc = new Map(
        statuses.map((s) => [
          s.locationId,
          { status: s.status, lockedByName: s.lockedByName, lockedById: s.lockedById },
        ]),
      );
    }

    const now = new Date();
    const soon = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180); // 6 months

    const enrichedLocations = locations.map((loc) => {
      const countries = new Set<string>();
      const containers = new Set<string>();
      let totalCartons = 0;
      let isMixed = false;
      let expiryState: 'OK' | 'SOON' | 'EXPIRED' = 'OK';

      for (const pal of loc.pallets) {
        if (pal.isMixed) isMixed = true;
        for (const line of pal.lines) {
          totalCartons += line.qtyCartons;
          if (line.containerOrder?.countryIso2) countries.add(line.containerOrder.countryIso2);
          if (line.containerOrder?.contNo) containers.add(line.containerOrder.contNo);
          if (line.lot?.bestBefore) {
            if (line.lot.bestBefore < now) expiryState = 'EXPIRED';
            else if (line.lot.bestBefore < soon && expiryState !== 'EXPIRED') expiryState = 'SOON';
          }
        }
      }
      if (countries.size > 1 || containers.size > 1) isMixed = true;

      const countStatus = countStatusByLoc.get(loc.id);
      return {
        ...loc,
        primaryCountryIso2: countries.size === 1 ? Array.from(countries)[0] : null,
        countries: Array.from(countries),
        containers: Array.from(containers),
        totalCartons,
        isMixed,
        expiryState,
        isReserved: loc.reservations.length > 0,
        countStatus: countStatus?.status ?? 'PENDING',
        lockedByName: countStatus?.lockedByName ?? null,
      };
    });

    res.json({
      warehouse,
      publishedVersion: published
        ? {
            id: published.id,
            versionNo: published.versionNo,
            publishedAt: published.publishedAt,
            elements: published.elements.map(serializeElement),
          }
        : null,
      zones,
      bays,
      locations: enrichedLocations,
    });
  }),
);

// ── Individual Location helpers ───────────────────────────────────────────────

layoutRouter.patch(
  '/locations/:locationId',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = updateLocationSchema.parse(req.body);
    const updated = await prisma.location.update({
      where: { id: param(req, 'locationId') },
      data: body,
    });
    res.json({ location: updated });
  }),
);

layoutRouter.get(
  '/locations/:locationId/next',
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = await prisma.location.findUnique({ where: { id: param(req, 'locationId') } });
    if (!current) throw new AppError(404, 'Location not found', 'NOT_FOUND');

    const blockLocs = await prisma.location.findMany({
      where: {
        warehouseId: current.warehouseId,
        elementStableKey: current.elementStableKey,
        status: 'ACTIVE',
      },
      orderBy: [{ row: 'asc' }, { col: 'asc' }, { level: 'asc' }],
    });
    const idx = blockLocs.findIndex((l) => l.id === current.id);
    const next = idx >= 0 && idx + 1 < blockLocs.length ? blockLocs[idx + 1] : null;
    res.json({ nextLocation: next });
  }),
);
