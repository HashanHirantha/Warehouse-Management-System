import { Router } from 'express';
import { movePalletSchema, REALTIME_EVENTS, splitPalletSchema } from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError, asyncHandler, param } from '../../middleware/errorHandler.js';
import { emitRealtime } from '../../realtime/socket.js';

export const inventoryRouter = Router();

inventoryRouter.get(
  '/stock',
  requireAuth,
  asyncHandler(async (req, res) => {
    const warehouseId = typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const country = typeof req.query.country === 'string' ? req.query.country.toUpperCase() : '';
    const mixedOnly = req.query.mixed === 'true';
    const expiryOnly = req.query.expiry === 'true';

    const pallets = await prisma.pallet.findMany({
      where: {
        status: { in: ['STORED', 'RESERVED', 'STAGED', 'QUARANTINE'] },
        ...(warehouseId ? { location: { warehouseId } } : {}),
        ...(mixedOnly ? { isMixed: true } : {}),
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

    const now = new Date();
    const soon = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180);

    const filtered = pallets.filter((p) => {
      if (country) {
        const hasCountry = p.lines.some((l) => l.containerOrder?.countryIso2 === country);
        if (!hasCountry) return false;
      }
      if (expiryOnly) {
        const hasRisk = p.lines.some((l) => l.lot?.bestBefore && l.lot.bestBefore < soon);
        if (!hasRisk) return false;
      }
      if (!q) return true;

      const haystack = [
        p.lpn,
        p.fgPalletNo ?? '',
        p.location?.code ?? '',
        ...p.lines.flatMap((l) => [
          l.product.itemCode,
          l.product.description,
          l.product.loaderCode ?? '',
          ...l.product.barcodes.map((b) => b.barcode),
          l.containerOrder?.contNo ?? '',
          l.containerOrder?.client.name ?? '',
          l.containerOrder?.country.name ?? '',
          l.jobNo ?? '',
          l.lot?.lotCode ?? '',
        ]),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    const results = filtered.map((p) => ({
      ...p,
      totalCartons: p.lines.reduce((s, l) => s + l.qtyCartons, 0),
      hasExpired: p.lines.some((l) => l.lot?.bestBefore && l.lot.bestBefore < now),
      hasExpiringSoon: p.lines.some(
        (l) => l.lot?.bestBefore && l.lot.bestBefore >= now && l.lot.bestBefore < soon,
      ),
    }));

    res.json({
      count: results.length,
      matchingLocationIds: Array.from(new Set(results.map((r) => r.locationId).filter(Boolean))),
      pallets: results,
    });
  }),
);

inventoryRouter.post(
  '/pallets/:palletId/move',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = movePalletSchema.parse(req.body);
    const pallet = await prisma.pallet.findUnique({
      where: { id: param(req, 'palletId') },
      include: { location: true, lines: true },
    });
    if (!pallet) throw new AppError(404, 'Pallet not found', 'NOT_FOUND');

    const dest = await prisma.location.findUnique({ where: { id: body.toLocationId } });
    if (!dest || dest.status !== 'ACTIVE') {
      throw new AppError(409, 'Destination slot is blocked or unavailable', 'SLOT_UNAVAILABLE');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const moved = await tx.pallet.update({
        where: { id: pallet.id },
        data: { locationId: dest.id, status: dest.type === 'STAGING' ? 'STAGED' : 'STORED' },
        include: { location: true },
      });

      for (const line of pallet.lines) {
        await tx.stockMovement.create({
          data: {
            type: 'MOVE',
            palletLineId: line.id,
            productId: line.productId,
            containerOrderId: line.containerOrderId,
            fromLocationId: pallet.locationId,
            toLocationId: dest.id,
            qtyDelta: 0,
            userId: req.user?.id,
            reason: body.reason ?? `Moved ${pallet.lpn} to ${dest.code}`,
          },
        });
      }

      return moved;
    });

    emitRealtime(REALTIME_EVENTS.STOCK_CHANGED, {
      warehouseId: dest.warehouseId,
      palletId: pallet.id,
      fromLocationId: pallet.locationId,
      toLocationId: dest.id,
    });

    res.json({ pallet: updated });
  }),
);

inventoryRouter.post(
  '/pallets/:palletId/split',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = splitPalletSchema.parse(req.body);
    const pallet = await prisma.pallet.findUnique({
      where: { id: param(req, 'palletId') },
      include: { lines: true, location: true },
    });
    if (!pallet) throw new AppError(404, 'Pallet not found', 'NOT_FOUND');

    const line = pallet.lines.find((l) => l.id === body.lineId);
    if (!line) throw new AppError(404, 'Pallet line not found', 'NOT_FOUND');
    if (body.qtyCartons > line.qtyCartons) {
      throw new AppError(400, 'Split quantity exceeds line quantity', 'INVALID_QTY');
    }

    const count = await prisma.pallet.count();
    const newLpn = body.targetLpn?.trim() || `P-${String(100 + count + 1).padStart(6, '0')}`;
    const destLocId = body.targetLocationId ?? pallet.locationId;

    const result = await prisma.$transaction(async (tx) => {
      const newPallet = await tx.pallet.create({
        data: {
          lpn: newLpn,
          locationId: destLocId,
          status: 'STORED',
          isMixed: false,
          createdFrom: 'SPLIT',
        },
      });

      const newLine = await tx.palletLine.create({
        data: {
          palletId: newPallet.id,
          productId: line.productId,
          containerOrderId: line.containerOrderId,
          jobNo: line.jobNo,
          lotId: line.lotId,
          qtyCartons: body.qtyCartons,
        },
      });

      if (body.qtyCartons === line.qtyCartons) {
        await tx.palletLine.delete({ where: { id: line.id } });
      } else {
        await tx.palletLine.update({
          where: { id: line.id },
          data: { qtyCartons: line.qtyCartons - body.qtyCartons },
        });
      }

      const remaining = await tx.palletLine.findMany({ where: { palletId: pallet.id } });
      const remainingConts = new Set(remaining.map((r) => r.containerOrderId).filter(Boolean));
      await tx.pallet.update({
        where: { id: pallet.id },
        data: {
          isMixed: remainingConts.size > 1,
          status: remaining.length === 0 ? 'EMPTY' : pallet.status,
          locationId: remaining.length === 0 ? null : pallet.locationId,
        },
      });

      await tx.stockMovement.create({
        data: {
          type: 'SPLIT',
          palletLineId: newLine.id,
          productId: line.productId,
          containerOrderId: line.containerOrderId,
          fromLocationId: pallet.locationId,
          toLocationId: destLocId,
          qtyDelta: body.qtyCartons,
          userId: req.user?.id,
          reason: `Split ${body.qtyCartons} ctns from ${pallet.lpn} to ${newLpn}`,
        },
      });

      return { sourcePalletId: pallet.id, newPallet };
    });

    emitRealtime(REALTIME_EVENTS.STOCK_CHANGED, {
      warehouseId: pallet.location?.warehouseId,
      palletId: pallet.id,
    });

    res.status(201).json(result);
  }),
);

inventoryRouter.get(
  '/pallets/:palletId/history',
  requireAuth,
  asyncHandler(async (req, res) => {
    const pallet = await prisma.pallet.findUnique({
      where: { id: param(req, 'palletId') },
      include: { lines: { select: { id: true } } },
    });
    if (!pallet) throw new AppError(404, 'Pallet not found', 'NOT_FOUND');

    const lineIds = pallet.lines.map((l) => l.id);
    const movements = await prisma.stockMovement.findMany({
      where: { palletLineId: { in: lineIds } },
      include: {
        fromLocation: { select: { code: true } },
        toLocation: { select: { code: true } },
        user: { select: { fullName: true, username: true } },
      },
      orderBy: { ts: 'desc' },
      take: 40,
    });
    res.json({ movements });
  }),
);
