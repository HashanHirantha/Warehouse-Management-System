import { Router } from 'express';
import ExcelJS from 'exceljs';
import {
  createCountEntrySchema,
  createCountSessionSchema,
  REALTIME_EVENTS,
  updateCountLocationStatusSchema,
} from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError, asyncHandler, param } from '../../middleware/errorHandler.js';
import { emitRealtime } from '../../realtime/socket.js';

export const countingRouter = Router();

async function nextPalletLpn(): Promise<string> {
  const count = await prisma.pallet.count();
  return `P-${String(100 + count + 1).padStart(6, '0')}`;
}

countingRouter.get(
  '/count-sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined;
    const sessions = await prisma.countSession.findMany({
      where: warehouseId ? { warehouseId } : undefined,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        _count: { select: { entries: true, locationStatuses: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ sessions });
  }),
);

countingRouter.post(
  '/count-sessions',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createCountSessionSchema.parse(req.body);
    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.countSession.create({
        data: {
          warehouseId: body.warehouseId,
          name: body.name,
          type: body.type,
          blind: body.blind,
          status: 'ACTIVE',
          startedAt: new Date(),
          createdById: req.user?.id,
        },
      });
      const locs = await tx.location.findMany({
        where: { warehouseId: body.warehouseId, status: 'ACTIVE', type: { in: ['NORMAL', 'OVERFLOW'] } },
      });
      for (const loc of locs) {
        await tx.countLocationStatus.create({
          data: { sessionId: created.id, locationId: loc.id, status: 'PENDING' },
        });
      }
      return created;
    });
    res.status(201).json({ session });
  }),
);

countingRouter.get(
  '/count-sessions/:sessionId/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = param(req, 'sessionId');
    const session = await prisma.countSession.findUnique({
      where: { id: sessionId },
      include: { warehouse: true },
    });
    if (!session) throw new AppError(404, 'Count session not found', 'NOT_FOUND');

    const [locStatuses, entries, pallets] = await Promise.all([
      prisma.countLocationStatus.findMany({
        where: { sessionId },
        include: { location: true },
      }),
      prisma.countEntry.findMany({
        where: { sessionId, voidedAt: null },
        include: {
          location: true,
          user: { select: { id: true, fullName: true, username: true } },
          pallet: {
            include: {
              lines: {
                include: {
                  product: true,
                  containerOrder: { include: { country: true, client: true } },
                  lot: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.pallet.findMany({
        where: {
          location: { warehouseId: session.warehouseId },
          status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] },
        },
        include: {
          location: true,
          lines: {
            include: {
              product: true,
              containerOrder: { include: { country: true, client: true } },
              lot: true,
            },
          },
        },
      }),
    ]);

    const totalLocations = locStatuses.length;
    const doneLocations = locStatuses.filter((s) => s.status === 'DONE' || s.status === 'EMPTY').length;
    const inProgress = locStatuses.filter((s) => s.status === 'IN_PROGRESS');
    const activeCounters = new Set(inProgress.map((s) => s.lockedByName).filter(Boolean));
    const progressPct = totalLocations > 0 ? Math.round((doneLocations / totalLocations) * 100) : 0;

    // Live totals by Country
    const countryTotalsMap = new Map<
      string,
      { iso2: string; name: string; color: string; cartons: number; pallets: number }
    >();
    let totalCartons = 0;

    // Exceptions detection
    const exceptions: Array<{
      id: string;
      kind: 'EXPIRED' | 'DUPLICATE_FG' | 'RECOUNT' | 'MIXED_PALLET';
      severity: 'HIGH' | 'MEDIUM';
      title: string;
      locationCode: string;
      timestamp: string;
    }> = [];

    const now = new Date();
    const fgSeen = new Map<string, string>();

    for (const pal of pallets) {
      const palCountries = new Set<string>();
      if (pal.fgPalletNo) {
        if (fgSeen.has(pal.fgPalletNo)) {
          exceptions.push({
            id: `dup-${pal.id}`,
            kind: 'DUPLICATE_FG',
            severity: 'HIGH',
            title: `Duplicate FG #${pal.fgPalletNo}`,
            locationCode: pal.location?.code ?? 'Unknown',
            timestamp: pal.updatedAt.toISOString(),
          });
        } else {
          fgSeen.set(pal.fgPalletNo, pal.location?.code ?? '');
        }
      }

      for (const line of pal.lines) {
        totalCartons += line.qtyCartons;
        const iso = line.containerOrder?.countryIso2 ?? 'UN';
        const cName = line.containerOrder?.country?.name ?? 'Unassigned';
        const cColor = line.containerOrder?.country?.color ?? '#94A3B8';
        const cur = countryTotalsMap.get(iso) ?? {
          iso2: iso,
          name: cName,
          color: cColor,
          cartons: 0,
          pallets: 0,
        };
        cur.cartons += line.qtyCartons;
        if (!palCountries.has(iso)) {
          cur.pallets += 1;
          palCountries.add(iso);
        }
        countryTotalsMap.set(iso, cur);

        if (line.lot?.bestBefore && line.lot.bestBefore < now) {
          exceptions.push({
            id: `exp-${line.id}`,
            kind: 'EXPIRED',
            severity: 'HIGH',
            title: `Expired Lot ${line.lot.lotCode} (${line.lot.bestBefore.getUTCFullYear()})`,
            locationCode: pal.location?.code ?? 'Unknown',
            timestamp: pal.updatedAt.toISOString(),
          });
        }
      }
    }

    for (const s of locStatuses.filter((ls) => ls.status === 'RECOUNT')) {
      exceptions.push({
        id: `rec-${s.id}`,
        kind: 'RECOUNT',
        severity: 'MEDIUM',
        title: `Recount requested`,
        locationCode: s.location.code,
        timestamp: session.updatedAt.toISOString(),
      });
    }

    const countryTotals = Array.from(countryTotalsMap.values()).sort((a, b) => b.cartons - a.cartons);

    const liveFeed = entries.map((e) => {
      const firstLine = e.pallet?.lines[0];
      return {
        id: e.id,
        createdAt: e.createdAt,
        userName: e.user.fullName.split(' ')[0],
        locationCode: e.location.code,
        lpn: e.lpn ?? e.pallet?.lpn ?? '',
        fgPalletNo: e.fgPalletNo,
        totalCartons: e.totalCartons,
        contNo: firstLine?.containerOrder?.contNo ?? null,
        productCode: firstLine?.product.itemCode ?? null,
        isMixed: e.pallet?.isMixed ?? false,
      };
    });

    res.json({
      session,
      kpis: {
        doneLocations,
        totalLocations,
        progressPct,
        palletsRecorded: pallets.length,
        totalCartons,
        activeCountersCount: Math.max(activeCounters.size, inProgress.length),
        activeCounters: Array.from(activeCounters),
        exceptionsCount: exceptions.length,
      },
      countryTotals,
      exceptions,
      liveFeed,
    });
  }),
);

countingRouter.post(
  '/count-sessions/:sessionId/locations/:locationId/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = param(req, 'sessionId');
    const locationId = param(req, 'locationId');
    const { status } = updateCountLocationStatusSchema.parse(req.body);
    const user = req.user!;

    const existing = await prisma.countLocationStatus.findUnique({
      where: { sessionId_locationId: { sessionId, locationId } },
      include: { location: true },
    });

    if (
      status === 'IN_PROGRESS' &&
      existing?.status === 'IN_PROGRESS' &&
      existing.lockedById &&
      existing.lockedById !== user.id
    ) {
      throw new AppError(
        409,
        `Location ${existing.location.code} is currently being counted by ${existing.lockedByName}`,
        'LOCATION_LOCKED',
      );
    }

    const updated = await prisma.countLocationStatus.upsert({
      where: { sessionId_locationId: { sessionId, locationId } },
      update: {
        status,
        lockedById: status === 'IN_PROGRESS' ? user.id : null,
        lockedByName: status === 'IN_PROGRESS' ? user.fullName.split(' ')[0] : null,
        lockedAt: status === 'IN_PROGRESS' ? new Date() : null,
        doneById: status === 'DONE' || status === 'EMPTY' ? user.id : null,
        doneAt: status === 'DONE' || status === 'EMPTY' ? new Date() : null,
      },
      create: {
        sessionId,
        locationId,
        status,
        lockedById: status === 'IN_PROGRESS' ? user.id : null,
        lockedByName: status === 'IN_PROGRESS' ? user.fullName.split(' ')[0] : null,
        lockedAt: status === 'IN_PROGRESS' ? new Date() : null,
      },
      include: { location: true },
    });

    emitRealtime(
      REALTIME_EVENTS.COUNT_LOCATION_STATUS,
      {
        sessionId,
        locationId,
        locationCode: updated.location.code,
        status: updated.status,
        lockedByName: updated.lockedByName,
      },
      `session:${sessionId}`,
    );

    res.json({ locationStatus: updated });
  }),
);

countingRouter.post(
  '/count-sessions/:sessionId/entries',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessionId = param(req, 'sessionId');
    const body = createCountEntrySchema.parse(req.body);
    const user = req.user!;

    // Idempotency guard (offline retry safe!)
    const existing = await prisma.countEntry.findUnique({
      where: { clientUuid: body.clientUuid },
      include: { pallet: true, location: true },
    });
    if (existing) {
      res.json({ entry: existing, idempotentHit: true });
      return;
    }

    const session = await prisma.countSession.findUnique({ where: { id: sessionId } });
    if (!session || session.status !== 'ACTIVE') {
      throw new AppError(409, 'Count session is not active', 'SESSION_INACTIVE');
    }

    const location = await prisma.location.findUnique({ where: { id: body.locationId } });
    if (!location) throw new AppError(404, 'Location not found', 'NOT_FOUND');

    const totalCartons = body.lines.reduce((sum, l) => sum + l.qtyCartons, 0);
    const distinctConts = new Set(body.lines.map((l) => l.containerOrderId).filter(Boolean));
    const isMixed = distinctConts.size > 1 || body.lines.length > 1;

    // Duplicate FG Pallet Number check
    let duplicateConflict: { lpn: string; locationCode: string } | null = null;
    if (body.fgPalletNo) {
      const dup = await prisma.pallet.findFirst({
        where: {
          fgPalletNo: body.fgPalletNo,
          status: { in: ['STORED', 'RESERVED', 'STAGED'] },
          locationId: { not: body.locationId },
        },
        include: { location: true },
      });
      if (dup) {
        duplicateConflict = { lpn: dup.lpn, locationCode: dup.location?.code ?? 'Unknown' };
      }
    }

    const lpn = body.lpn?.trim() || (await nextPalletLpn());

    const result = await prisma.$transaction(async (tx) => {
      // Create or update pallet at this location
      const pallet = await tx.pallet.upsert({
        where: { lpn },
        update: {
          fgPalletNo: body.fgPalletNo ?? undefined,
          locationId: body.locationId,
          status: 'STORED',
          isMixed,
        },
        create: {
          lpn,
          fgPalletNo: body.fgPalletNo ?? null,
          locationId: body.locationId,
          status: 'STORED',
          isMixed,
          createdFrom: 'COUNT',
        },
      });

      // Replace pallet lines with counted lines & write immutable StockMovement ledger rows
      await tx.palletLine.deleteMany({ where: { palletId: pallet.id } });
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
            palletId: pallet.id,
            productId: line.productId,
            containerOrderId: line.containerOrderId ?? null,
            jobNo: line.jobNo ?? null,
            lotId,
            qtyCartons: line.qtyCartons,
          },
        });

        await tx.stockMovement.create({
          data: {
            type: 'COUNT_ADJ',
            palletLineId: pl.id,
            productId: line.productId,
            containerOrderId: line.containerOrderId ?? null,
            toLocationId: body.locationId,
            qtyDelta: line.qtyCartons,
            refType: 'COUNT_SESSION',
            refId: sessionId,
            userId: user.id,
            reason: `Stock count at ${location.code}`,
          },
        });
      }

      const entry = await tx.countEntry.create({
        data: {
          clientUuid: body.clientUuid,
          sessionId,
          locationId: body.locationId,
          palletId: pallet.id,
          fgPalletNo: body.fgPalletNo ?? null,
          lpn: pallet.lpn,
          source: body.source,
          rawScansJson: JSON.stringify(body.rawScans),
          linesJson: JSON.stringify(body.lines),
          totalCartons,
          ocrConfidence: body.ocrConfidence ?? null,
          userId: user.id,
        },
      });

      await tx.countLocationStatus.upsert({
        where: { sessionId_locationId: { sessionId, locationId: body.locationId } },
        update: {
          status: 'DONE',
          lockedById: null,
          lockedByName: null,
          doneById: user.id,
          doneAt: new Date(),
        },
        create: {
          sessionId,
          locationId: body.locationId,
          status: 'DONE',
          doneById: user.id,
          doneAt: new Date(),
        },
      });

      return { entry, pallet };
    });

    emitRealtime(
      REALTIME_EVENTS.COUNT_ENTRY_CREATED,
      {
        sessionId,
        warehouseId: session.warehouseId,
        locationId: location.id,
        locationCode: location.code,
        lpn: result.pallet.lpn,
        fgPalletNo: body.fgPalletNo,
        totalCartons,
        userName: user.fullName.split(' ')[0],
        duplicateConflict,
      },
      `session:${sessionId}`,
    );

    res.status(201).json({ ...result, duplicateConflict });
  }),
);

countingRouter.post(
  '/count-entries/:entryId/void',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Supervisor void';
    const updated = await prisma.countEntry.update({
      where: { id: param(req, 'entryId') },
      data: { voidedAt: new Date(), voidReason: reason },
    });
    emitRealtime(REALTIME_EVENTS.COUNT_ENTRY_VOIDED, { entryId: updated.id, reason });
    res.json({ entry: updated });
  }),
);

// ── Excel Stock Report Export ─────────────────────────────────────────────────

countingRouter.get(
  '/reports/stock.xlsx',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined;
    const pallets = await prisma.pallet.findMany({
      where: {
        status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] },
        ...(warehouseId ? { location: { warehouseId } } : {}),
      },
      include: {
        location: { include: { zone: true, warehouse: true } },
        lines: {
          include: {
            product: { include: { barcodes: true } },
            containerOrder: { include: { client: true, country: true } },
            lot: true,
          },
        },
      },
      orderBy: { lpn: 'asc' },
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Basilur Stock By Location');
    ws.columns = [
      { header: 'Warehouse', key: 'warehouse', width: 12 },
      { header: 'Slot', key: 'slot', width: 14 },
      { header: 'Zone', key: 'zone', width: 16 },
      { header: 'Pallet LPN', key: 'lpn', width: 14 },
      { header: 'FG Pallet #', key: 'fg', width: 12 },
      { header: 'Mixed?', key: 'mixed', width: 9 },
      { header: 'Country', key: 'country', width: 14 },
      { header: 'Client', key: 'client', width: 26 },
      { header: 'Container#', key: 'cont', width: 14 },
      { header: 'Job#', key: 'job', width: 10 },
      { header: 'Item Code', key: 'item', width: 12 },
      { header: 'Product', key: 'product', width: 34 },
      { header: 'Barcode (ITF-14)', key: 'barcode', width: 18 },
      { header: 'Cartons', key: 'qty', width: 10 },
      { header: 'Lot', key: 'lot', width: 14 },
      { header: 'Best Before', key: 'bb', width: 14 },
    ];

    ws.getRow(1).font = { bold: true };
    for (const p of pallets) {
      for (const l of p.lines) {
        ws.addRow({
          warehouse: p.location?.warehouse.code ?? '',
          slot: p.location?.code ?? '',
          zone: p.location?.zone?.name ?? '',
          lpn: p.lpn,
          fg: p.fgPalletNo ?? '',
          mixed: p.isMixed ? 'YES' : 'NO',
          country: l.containerOrder?.country?.name ?? '',
          client: l.containerOrder?.client?.name ?? '',
          cont: l.containerOrder?.contNo ?? '',
          job: l.jobNo ?? '',
          item: l.product.itemCode,
          product: l.product.description,
          barcode: l.product.barcodes[0]?.barcode ?? '',
          qty: l.qtyCartons,
          lot: l.lot?.lotCode ?? '',
          bb: l.lot?.bestBefore ? l.lot.bestBefore.toISOString().slice(0, 10) : '',
        });
      }
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="basilur-wms-stock.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  }),
);
