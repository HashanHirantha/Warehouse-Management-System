import { Router } from 'express';
import {
  buildCountryRearrangementPlan,
  COUNTRY_COLORS,
  createInstantAreaSchema,
  generateSlotsForElement,
  instantAllocateStockSchema,
  REALTIME_EVENTS,
  suggestStorageSlots,
  type AllocationCandidateSlot,
  type LayoutElementInput,
  type RearrangePalletInput,
  type RearrangeSlotInput,
} from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, asyncHandler, param } from '../../middleware/errorHandler.js';
import { emitRealtime } from '../../realtime/socket.js';

export const planningRouter = Router();

// ── Instant New Storage Area (Block in Existing Store OR Brand-New External Store) ──

planningRouter.post(
  '/areas/instant',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createInstantAreaSchema.parse(req.body);
    const blockW = Number(Math.max(4, body.cols * 1.5).toFixed(1));
    const blockH = Number(Math.max(3, body.rows * 1.5).toFixed(1));
    const stableKey = `area-${body.prefix.toLowerCase()}-${Date.now().toString(36)}`;

    if (body.mode === 'NEW_WAREHOUSE') {
      const whCode = (body.warehouseCode || body.prefix).toUpperCase();
      const whName = body.warehouseName || body.areaName;

      const existingWh = await prisma.warehouse.findUnique({ where: { code: whCode } });
      if (existingWh) {
        throw new AppError(409, `Warehouse code "${whCode}" already exists.`, 'DUPLICATE_WAREHOUSE');
      }

      const whW = Math.max(24, Math.ceil(blockW + 8), body.bayCount * 6 + 4);
      const whH = Math.max(18, Math.ceil(blockH + 9));

      const created = await prisma.$transaction(async (tx) => {
        const wh = await tx.warehouse.create({
          data: {
            code: whCode,
            name: whName,
            address: 'Instant Allocation Area',
            widthM: whW,
            lengthM: whH,
          },
        });

        let zoneId: string | null = null;
        if (body.countryIso2) {
          const cInfo = COUNTRY_COLORS[body.countryIso2];
          const z = await tx.zone.create({
            data: {
              warehouseId: wh.id,
              code: `Z-${body.countryIso2}`,
              name: `${cInfo?.name ?? body.countryIso2} Zone`,
              color: cInfo?.color ?? '#10B981',
              purpose: 'COUNTRY',
              countryIso2: body.countryIso2,
            },
          });
          zoneId = z.id;
        }

        const v1 = await tx.layoutVersion.create({
          data: {
            warehouseId: wh.id,
            versionNo: 1,
            status: 'PUBLISHED',
            notes: `Instant area "${body.areaName}" (${body.rows}×${body.cols}×${body.levels})`,
            createdById: req.user?.id,
            publishedAt: new Date(),
          },
        });

        // Add requested unified bays along North wall
        for (let i = 0; i < body.bayCount; i++) {
          const bayKey = `bay-${i + 1}-${Date.now().toString(36)}`;
          const bayCode = `BAY-${i + 1}`;
          const bayX = 3 + i * 6;
          await tx.layoutElement.create({
            data: {
              layoutVersionId: v1.id,
              stableKey: bayKey,
              type: 'DOCK_BAY',
              name: `BAY ${i + 1}`,
              prefix: bayCode,
              x: bayX,
              y: 0.4,
              width: 4.5,
              height: 1.4,
              isStorage: false,
              configJson: JSON.stringify({ wallEdge: 'N', bayStatus: 'ACTIVE' }),
              styleJson: '{}',
            },
          });
          await tx.dockBay.create({
            data: {
              warehouseId: wh.id,
              elementStableKey: bayKey,
              code: bayCode,
              name: `BAY ${i + 1}`,
              wallEdge: 'N',
              widthM: 4.5,
              status: 'ACTIVE',
              currentActivity: 'IDLE',
              firstVersion: 1,
            },
          });
        }

        const areaEl: LayoutElementInput = {
          stableKey,
          type: body.areaType,
          name: body.areaName,
          prefix: body.prefix,
          x: 3,
          y: 4,
          width: blockW,
          height: blockH,
          rotation: 0,
          isStorage: true,
          config: {
            rows: body.rows,
            cols: body.cols,
            levels: body.levels,
            zoneId,
            numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
          },
          style: { color: body.countryIso2 ? COUNTRY_COLORS[body.countryIso2]?.color : '#F59E0B' },
        };

        await tx.layoutElement.create({
          data: {
            layoutVersionId: v1.id,
            stableKey: areaEl.stableKey,
            type: areaEl.type,
            name: areaEl.name,
            prefix: areaEl.prefix,
            x: areaEl.x,
            y: areaEl.y,
            width: areaEl.width,
            height: areaEl.height,
            rotation: 0,
            isStorage: true,
            configJson: JSON.stringify(areaEl.config),
            styleJson: JSON.stringify(areaEl.style),
          },
        });

        const slots = generateSlotsForElement(areaEl);
        for (const s of slots) {
          await tx.location.create({
            data: {
              warehouseId: wh.id,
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
              firstVersion: 1,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            userId: req.user?.id,
            action: 'INSTANT_WAREHOUSE_CREATED',
            entity: 'Warehouse',
            entityId: wh.id,
            afterJson: JSON.stringify({ code: wh.code, slots: slots.length, bays: body.bayCount }),
          },
        });

        return { warehouse: wh, elementStableKey: stableKey, slotsCreated: slots.length };
      });

      emitRealtime(
        REALTIME_EVENTS.LAYOUT_PUBLISHED,
        { warehouseId: created.warehouse.id, versionNo: 1 },
        `warehouse:${created.warehouse.id}`,
      );
      res.status(201).json(created);
      return;
    }

    // Mode B: Add instant storage block inside an existing warehouse and publish immediately
    if (!body.warehouseId) {
      throw new AppError(400, 'warehouseId is required when adding a block to an existing warehouse', 'VALIDATION_ERROR');
    }

    const wh = await prisma.warehouse.findUnique({ where: { id: body.warehouseId } });
    if (!wh) throw new AppError(404, 'Warehouse not found', 'NOT_FOUND');

    const published = await prisma.layoutVersion.findFirst({
      where: { warehouseId: wh.id, status: 'PUBLISHED' },
      orderBy: { versionNo: 'desc' },
      include: { elements: true },
    });

    const latestVersion = await prisma.layoutVersion.findFirst({
      where: { warehouseId: wh.id },
      orderBy: { versionNo: 'desc' },
    });

    const existingPrefix = await prisma.location.findFirst({
      where: {
        warehouseId: wh.id,
        status: { not: 'RETIRED' },
        code: { startsWith: `${body.prefix}-` },
      },
    });
    if (existingPrefix) {
      throw new AppError(
        409,
        `Slot prefix "${body.prefix}" is already in use in ${wh.code}. Choose a different prefix (e.g. ${body.prefix}2).`,
        'DUPLICATE_PREFIX',
      );
    }

    // Auto-place cleanly below existing elements (expanding warehouse floor height if needed)
    const maxY = (published?.elements ?? []).reduce((m, e) => Math.max(m, e.y + e.height), 4);
    const placeX = 3;
    const placeY = Number((maxY + 2).toFixed(1));
    const neededW = Math.max(wh.widthM, Math.ceil(placeX + blockW + 3));
    const neededH = Math.max(wh.lengthM, Math.ceil(placeY + blockH + 3));

    const created = await prisma.$transaction(async (tx) => {
      if (neededW > wh.widthM || neededH > wh.lengthM) {
        await tx.warehouse.update({
          where: { id: wh.id },
          data: { widthM: neededW, lengthM: neededH },
        });
      }

      let zoneId: string | null = null;
      if (body.countryIso2) {
        const existingZone = await tx.zone.findFirst({
          where: { warehouseId: wh.id, countryIso2: body.countryIso2, isActive: true },
        });
        if (existingZone) {
          zoneId = existingZone.id;
        } else {
          const cInfo = COUNTRY_COLORS[body.countryIso2];
          const z = await tx.zone.create({
            data: {
              warehouseId: wh.id,
              code: `Z-${body.countryIso2}-${Date.now().toString(36).slice(-2).toUpperCase()}`,
              name: `${cInfo?.name ?? body.countryIso2} Zone`,
              color: cInfo?.color ?? '#10B981',
              purpose: 'COUNTRY',
              countryIso2: body.countryIso2,
            },
          });
          zoneId = z.id;
        }
      }

      if (published) {
        await tx.layoutVersion.update({
          where: { id: published.id },
          data: { status: 'ARCHIVED' },
        });
      }

      const nextVersionNo = (latestVersion?.versionNo ?? 0) + 1;
      const newVer = await tx.layoutVersion.create({
        data: {
          warehouseId: wh.id,
          versionNo: nextVersionNo,
          status: 'PUBLISHED',
          notes: `Added instant area "${body.areaName}" (${body.rows}×${body.cols}×${body.levels})`,
          createdById: req.user?.id,
          publishedAt: new Date(),
        },
      });

      // Carry forward existing published elements
      for (const el of published?.elements ?? []) {
        await tx.layoutElement.create({
          data: {
            layoutVersionId: newVer.id,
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
          },
        });
      }

      const areaEl: LayoutElementInput = {
        stableKey,
        type: body.areaType,
        name: body.areaName,
        prefix: body.prefix,
        x: placeX,
        y: placeY,
        width: blockW,
        height: blockH,
        rotation: 0,
        isStorage: true,
        config: {
          rows: body.rows,
          cols: body.cols,
          levels: body.levels,
          zoneId,
          numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
        },
        style: { color: body.countryIso2 ? COUNTRY_COLORS[body.countryIso2]?.color : '#F59E0B' },
      };

      await tx.layoutElement.create({
        data: {
          layoutVersionId: newVer.id,
          stableKey: areaEl.stableKey,
          type: areaEl.type,
          name: areaEl.name,
          prefix: areaEl.prefix,
          x: areaEl.x,
          y: areaEl.y,
          width: areaEl.width,
          height: areaEl.height,
          rotation: 0,
          isStorage: true,
          configJson: JSON.stringify(areaEl.config),
          styleJson: JSON.stringify(areaEl.style),
        },
      });

      const slots = generateSlotsForElement(areaEl);
      for (const s of slots) {
        await tx.location.create({
          data: {
            warehouseId: wh.id,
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
            firstVersion: nextVersionNo,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: req.user?.id,
          action: 'INSTANT_AREA_ADDED',
          entity: 'LayoutVersion',
          entityId: newVer.id,
          afterJson: JSON.stringify({ area: body.areaName, prefix: body.prefix, slots: slots.length }),
        },
      });

      return { warehouse: wh, versionNo: nextVersionNo, elementStableKey: stableKey, slotsCreated: slots.length };
    });

    emitRealtime(
      REALTIME_EVENTS.LAYOUT_PUBLISHED,
      { warehouseId: wh.id, versionNo: created.versionNo },
      `warehouse:${wh.id}`,
    );
    res.status(201).json(created);
  }),
);

// ── Instant Stock Allocation (New Incoming Pallet OR Bulk Move Existing Pallets) ──

planningRouter.post(
  '/allocation/instant',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = instantAllocateStockSchema.parse(req.body);
    const userId = req.user?.id;

    const freeSlots = await prisma.location.findMany({
      where: {
        warehouseId: body.targetWarehouseId,
        status: 'ACTIVE',
        ...(body.targetElementKey ? { elementStableKey: body.targetElementKey } : {}),
        pallets: { none: { status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] } } },
      },
      orderBy: [{ elementStableKey: 'asc' }, { row: 'asc' }, { col: 'asc' }, { level: 'asc' }],
    });

    if (body.mode === 'NEW_PALLET') {
      let targetSlot = body.targetLocationId
        ? await prisma.location.findUnique({ where: { id: body.targetLocationId } })
        : freeSlots[0] ?? null;

      if (!targetSlot || targetSlot.status !== 'ACTIVE' || targetSlot.warehouseId !== body.targetWarehouseId) {
        throw new AppError(409, 'No available free slot found in the selected area.', 'NO_FREE_SLOT');
      }

      const totalCartons = body.lines.reduce((s, l) => s + l.qtyCartons, 0);
      const distinctConts = new Set(body.lines.map((l) => l.containerOrderId).filter(Boolean));
      const isMixed = distinctConts.size > 1 || body.lines.length > 1;
      const count = await prisma.pallet.count();
      const lpn = body.lpn?.trim() || `P-${String(100 + count + 1).padStart(6, '0')}`;

      const pallet = await prisma.$transaction(async (tx) => {
        const pal = await tx.pallet.create({
          data: {
            lpn,
            fgPalletNo: body.fgPalletNo ?? null,
            locationId: targetSlot!.id,
            status: targetSlot!.type === 'STAGING' ? 'STAGED' : 'STORED',
            isMixed,
            createdFrom: 'RECEIPT',
          },
        });

        for (const line of body.lines) {
          let lotId: string | null = null;
          if (line.lotCode) {
            const lot = await tx.lot.upsert({
              where: { productId_lotCode: { productId: line.productId, lotCode: line.lotCode } },
              update: { bestBefore: line.bestBefore ? new Date(line.bestBefore) : undefined },
              create: {
                productId: line.productId,
                lotCode: line.lotCode,
                bestBefore: line.bestBefore ? new Date(line.bestBefore) : null,
              },
            });
            lotId = lot.id;
          }

          const pl = await tx.palletLine.create({
            data: {
              palletId: pal.id,
              productId: line.productId,
              containerOrderId: line.containerOrderId ?? null,
              jobNo: line.jobNo ?? null,
              lotId,
              qtyCartons: line.qtyCartons,
            },
          });

          await tx.stockMovement.create({
            data: {
              type: 'RECEIPT',
              palletLineId: pl.id,
              productId: line.productId,
              containerOrderId: line.containerOrderId ?? null,
              toLocationId: targetSlot!.id,
              qtyDelta: line.qtyCartons,
              refType: 'INSTANT_ALLOCATION',
              userId,
              reason: body.reason || `Instant allocation into ${targetSlot!.code}`,
            },
          });
        }

        return pal;
      });

      emitRealtime(REALTIME_EVENTS.STOCK_CHANGED, {
        warehouseId: body.targetWarehouseId,
        palletId: pallet.id,
        toLocationId: targetSlot.id,
      });

      res.status(201).json({
        mode: 'NEW_PALLET',
        allocations: [
          {
            palletId: pallet.id,
            lpn: pallet.lpn,
            fromCode: 'INCOMING',
            toLocationId: targetSlot.id,
            toCode: targetSlot.code,
            totalCartons,
          },
        ],
      });
      return;
    }

    // Mode B: EXISTING_PALLETS (Single or Bulk Relocate across any warehouse/area!)
    const pallets = await prisma.pallet.findMany({
      where: { id: { in: body.palletIds } },
      include: { location: true, lines: true },
    });
    if (pallets.length === 0) {
      throw new AppError(404, 'No matching pallets found to allocate.', 'NOT_FOUND');
    }

    let destinationSlots = freeSlots;
    if (body.targetLocationIds && body.targetLocationIds.length > 0) {
      const explicit = await prisma.location.findMany({
        where: {
          id: { in: body.targetLocationIds },
          warehouseId: body.targetWarehouseId,
          status: 'ACTIVE',
        },
      });
      const byId = new Map(explicit.map((l) => [l.id, l]));
      const orderedExplicit = body.targetLocationIds
        .map((id) => byId.get(id))
        .filter((l): l is NonNullable<typeof l> => Boolean(l));
      // Append remaining free slots if user picked fewer explicit slots than pallets
      const usedIds = new Set(orderedExplicit.map((l) => l.id));
      destinationSlots = [...orderedExplicit, ...freeSlots.filter((l) => !usedIds.has(l.id))];
    }

    if (destinationSlots.length < pallets.length) {
      throw new AppError(
        409,
        `Need ${pallets.length} free slot(s) in this area, but only ${destinationSlots.length} available. Create a larger instant area or select fewer pallets.`,
        'INSUFFICIENT_SLOTS',
      );
    }

    const allocations: Array<{
      palletId: string;
      lpn: string;
      fromCode: string;
      toLocationId: string;
      toCode: string;
      totalCartons: number;
    }> = [];

    const affectedWarehouses = new Set<string>([body.targetWarehouseId]);

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < pallets.length; i++) {
        const pal = pallets[i];
        const dest = destinationSlots[i];
        if (pal.location?.warehouseId) affectedWarehouses.add(pal.location.warehouseId);

        await tx.pallet.update({
          where: { id: pal.id },
          data: {
            locationId: dest.id,
            status: dest.type === 'STAGING' ? 'STAGED' : 'STORED',
          },
        });

        for (const line of pal.lines) {
          await tx.stockMovement.create({
            data: {
              type: 'MOVE',
              palletLineId: line.id,
              productId: line.productId,
              containerOrderId: line.containerOrderId,
              fromLocationId: pal.locationId,
              toLocationId: dest.id,
              qtyDelta: 0,
              refType: 'INSTANT_ALLOCATION',
              userId,
              reason:
                body.reason ||
                `Instant area allocation ${pal.location?.code ?? 'UNASSIGNED'} → ${dest.code}`,
            },
          });
        }

        allocations.push({
          palletId: pal.id,
          lpn: pal.lpn,
          fromCode: pal.location?.code ?? 'UNASSIGNED',
          toLocationId: dest.id,
          toCode: dest.code,
          totalCartons: pal.lines.reduce((s, l) => s + l.qtyCartons, 0),
        });
      }
    });

    for (const whId of affectedWarehouses) {
      emitRealtime(REALTIME_EVENTS.STOCK_CHANGED, { warehouseId: whId, count: allocations.length });
    }

    res.status(201).json({ mode: 'EXISTING_PALLETS', allocations });
  }),
);

planningRouter.post(
  '/allocation/suggest',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { warehouseId, countryIso2, clientId, containerOrderId, jobNo, bayId } = req.body ?? {};
    if (!warehouseId) throw new AppError(400, 'warehouseId is required', 'VALIDATION_ERROR');

    const [locations, rules, bay] = await Promise.all([
      prisma.location.findMany({
        where: { warehouseId, status: 'ACTIVE', type: { in: ['NORMAL', 'OVERFLOW'] } },
        include: {
          zone: true,
          pallets: {
            where: { status: { in: ['STORED', 'RESERVED', 'STAGED'] } },
            include: {
              lines: { include: { containerOrder: true } },
            },
          },
          reservations: { where: { status: 'ACTIVE', expiresAt: { gt: new Date() } } },
        },
      }),
      prisma.allocationRule.findMany({ where: { warehouseId, enabled: true } }),
      bayId ? prisma.dockBay.findUnique({ where: { id: bayId } }) : Promise.resolve(null),
    ]);

    // Precompute block-level neighbor context for scoring
    const blockContext = new Map<
      string,
      { countries: Set<string>; clients: Set<string>; containers: Set<string>; jobs: Set<string> }
    >();
    for (const loc of locations) {
      const ctx = blockContext.get(loc.elementStableKey) ?? {
        countries: new Set(),
        clients: new Set(),
        containers: new Set(),
        jobs: new Set(),
      };
      for (const p of loc.pallets) {
        for (const l of p.lines) {
          if (l.containerOrder?.countryIso2) ctx.countries.add(l.containerOrder.countryIso2);
          if (l.containerOrder?.clientId) ctx.clients.add(l.containerOrder.clientId);
          if (l.containerOrderId) ctx.containers.add(l.containerOrderId);
          if (l.jobNo) ctx.jobs.add(l.jobNo);
        }
      }
      blockContext.set(loc.elementStableKey, ctx);
    }

    const candidates: AllocationCandidateSlot[] = locations.map((loc) => {
      const ctx = blockContext.get(loc.elementStableKey);
      return {
        locationId: loc.id,
        code: loc.code,
        elementStableKey: loc.elementStableKey,
        zoneId: loc.zoneId,
        zoneCountryIso2: loc.zone?.countryIso2 ?? null,
        type: loc.type,
        status: loc.status,
        capacityPallets: loc.capacityPallets,
        occupiedPallets: loc.pallets.length,
        isReserved: loc.reservations.length > 0,
        x: loc.x,
        y: loc.y,
        neighborCountries: Array.from(ctx?.countries ?? []),
        neighborClients: Array.from(ctx?.clients ?? []),
        neighborContainers: Array.from(ctx?.containers ?? []),
        neighborJobs: Array.from(ctx?.jobs ?? []),
      };
    });

    const weightMap: Record<string, number> = {};
    for (const r of rules) weightMap[r.rule] = r.weight;

    // Optional bay coordinate lookup
    let bayPos: { x: number; y: number } | null = null;
    if (bay) {
      const pub = await prisma.layoutVersion.findFirst({
        where: { warehouseId, status: 'PUBLISHED' },
        include: { elements: { where: { stableKey: bay.elementStableKey } } },
      });
      if (pub?.elements[0]) {
        bayPos = { x: pub.elements[0].x, y: pub.elements[0].y };
      }
    }

    const suggestions = suggestStorageSlots(
      candidates,
      {
        countryIso2: countryIso2 ?? null,
        clientId: clientId ?? null,
        containerOrderId: containerOrderId ?? null,
        jobNo: jobNo ?? null,
        bayPosition: bayPos,
      },
      weightMap,
      5,
    );

    res.json({ suggestions });
  }),
);

async function computePlanForWarehouse(warehouseId: string) {
  const [pallets, locations] = await Promise.all([
    prisma.pallet.findMany({
      where: {
        location: { warehouseId },
        status: { in: ['STORED', 'RESERVED'] },
      },
      include: {
        location: { include: { zone: true } },
        lines: { include: { containerOrder: true } },
      },
    }),
    prisma.location.findMany({
      where: { warehouseId, status: 'ACTIVE', type: { in: ['NORMAL', 'OVERFLOW'] } },
      include: {
        zone: true,
        pallets: { where: { status: { in: ['STORED', 'RESERVED', 'STAGED'] } } },
      },
    }),
  ]);

  const palletInputs: RearrangePalletInput[] = pallets
    .filter((p) => p.location)
    .map((p) => {
      const countries = new Set(p.lines.map((l) => l.containerOrder?.countryIso2).filter(Boolean));
      const primary = Array.from(countries)[0] ?? null;
      return {
        palletId: p.id,
        lpn: p.lpn,
        locationId: p.location!.id,
        locationCode: p.location!.code,
        currentZoneCountry: p.location!.zone?.countryIso2 ?? null,
        countryIso2: primary,
        isMixed: p.isMixed || countries.size > 1,
        totalCartons: p.lines.reduce((s, l) => s + l.qtyCartons, 0),
      };
    });

  const slotInputs: RearrangeSlotInput[] = locations.map((loc) => ({
    locationId: loc.id,
    code: loc.code,
    zoneCountryIso2: loc.zone?.countryIso2 ?? null,
    isEmpty: loc.pallets.length === 0,
    type: loc.type,
    status: loc.status,
  }));

  return buildCountryRearrangementPlan(palletInputs, slotInputs);
}

planningRouter.get(
  '/rearrange/preview/:warehouseId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    const plan = await computePlanForWarehouse(warehouseId);
    const activeReleased = await prisma.rearrangePlan.findFirst({
      where: { warehouseId, status: 'RELEASED' },
      include: {
        tasks: {
          include: { pallet: { include: { lines: { include: { containerOrder: true, product: true } } } } },
          orderBy: { sequence: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ preview: plan, releasedPlan: activeReleased });
  }),
);

planningRouter.post(
  '/rearrange/release/:warehouseId',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const warehouseId = param(req, 'warehouseId');
    const plan = await computePlanForWarehouse(warehouseId);

    const created = await prisma.$transaction(async (tx) => {
      await tx.rearrangePlan.updateMany({
        where: { warehouseId, status: 'RELEASED' },
        data: { status: 'COMPLETED' },
      });

      const rp = await tx.rearrangePlan.create({
        data: {
          warehouseId,
          name: `Country-Wise Plan (${new Date().toISOString().slice(0, 10)})`,
          status: 'RELEASED',
          statsJson: JSON.stringify({
            beforeAlignmentPct: plan.beforeAlignmentPct,
            afterAlignmentPct: plan.afterAlignmentPct,
            mixedPalletsToSplit: plan.mixedPalletsToSplit,
            plannedMoves: plan.plannedMoves,
          }),
          tasks: {
            create: plan.tasks.map((t) => ({
              sequence: t.sequence,
              kind: t.kind,
              palletId: t.palletId,
              fromLocationId: t.fromLocationId,
              toLocationId: t.toLocationId,
              countryIso2: t.countryIso2,
              status: 'OPEN',
              note: t.note,
              estimatedMin: t.estimatedMinutes,
            })),
          },
        },
        include: { tasks: { orderBy: { sequence: 'asc' } } },
      });
      return rp;
    });

    emitRealtime(REALTIME_EVENTS.TASK_UPDATED, { warehouseId, planId: created.id });
    res.status(201).json({ plan: created });
  }),
);

planningRouter.post(
  '/move-tasks/:taskId/complete',
  requireAuth,
  asyncHandler(async (req, res) => {
    const task = await prisma.moveTask.findUnique({
      where: { id: param(req, 'taskId') },
      include: { pallet: { include: { lines: true } }, plan: true },
    });
    if (!task) throw new AppError(404, 'Move task not found', 'NOT_FOUND');

    const result = await prisma.$transaction(async (tx) => {
      if (task.kind === 'MOVE_TO_ZONE' && task.toLocationId) {
        await tx.pallet.update({
          where: { id: task.palletId },
          data: { locationId: task.toLocationId, status: 'STORED' },
        });
        for (const line of task.pallet.lines) {
          await tx.stockMovement.create({
            data: {
              type: 'MOVE',
              palletLineId: line.id,
              productId: line.productId,
              containerOrderId: line.containerOrderId,
              fromLocationId: task.fromLocationId,
              toLocationId: task.toLocationId,
              qtyDelta: 0,
              refType: 'REARRANGE_TASK',
              refId: task.id,
              userId: req.user?.id,
              reason: task.note,
            },
          });
        }
      } else if (task.kind === 'SPLIT_MIXED' && task.pallet.lines.length > 1) {
        // Automatically split secondary lines into clean new pallets
        const [, ...extraLines] = task.pallet.lines;
        let palletCount = await tx.pallet.count();
        for (const extra of extraLines) {
          palletCount++;
          const newLpn = `P-${String(100 + palletCount).padStart(6, '0')}`;
          const newPal = await tx.pallet.create({
            data: {
              lpn: newLpn,
              locationId: task.fromLocationId,
              status: 'STORED',
              isMixed: false,
              createdFrom: 'SPLIT',
            },
          });
          await tx.palletLine.update({
            where: { id: extra.id },
            data: { palletId: newPal.id },
          });
          await tx.stockMovement.create({
            data: {
              type: 'SPLIT',
              palletLineId: extra.id,
              productId: extra.productId,
              containerOrderId: extra.containerOrderId,
              fromLocationId: task.fromLocationId,
              toLocationId: task.fromLocationId,
              qtyDelta: extra.qtyCartons,
              refType: 'REARRANGE_TASK',
              refId: task.id,
              userId: req.user?.id,
              reason: `Auto-split mixed pallet ${task.pallet.lpn} → ${newLpn}`,
            },
          });
        }
        await tx.pallet.update({
          where: { id: task.palletId },
          data: { isMixed: false },
        });
      }

      const doneTask = await tx.moveTask.update({
        where: { id: task.id },
        data: { status: 'DONE', completedAt: new Date() },
      });
      return doneTask;
    });

    emitRealtime(REALTIME_EVENTS.STOCK_CHANGED, {
      warehouseId: task.plan.warehouseId,
      palletId: task.palletId,
    });
    emitRealtime(REALTIME_EVENTS.TASK_UPDATED, {
      warehouseId: task.plan.warehouseId,
      taskId: task.id,
    });

    res.json({ task: result });
  }),
);
