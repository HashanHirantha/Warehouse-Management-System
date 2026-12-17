import { Router } from 'express';
import {
  buildCountryRearrangementPlan,
  REALTIME_EVENTS,
  suggestStorageSlots,
  type AllocationCandidateSlot,
  type RearrangePalletInput,
  type RearrangeSlotInput,
} from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, asyncHandler, param } from '../../middleware/errorHandler.js';
import { emitRealtime } from '../../realtime/socket.js';

export const planningRouter = Router();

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
