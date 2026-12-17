import { Router } from 'express';
import {
  classifyScanCode,
  ocrFgLabelSchema,
  parseFgLabelText,
  scanResolveSchema,
} from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';

export const scanRouter = Router();

scanRouter.post(
  '/scan/resolve',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { code } = scanResolveSchema.parse(req.body);
    const classified = classifyScanCode(code);

    if (classified.type === 'LOCATION' && classified.locationCode) {
      const location = await prisma.location.findFirst({
        where: { code: classified.locationCode, status: { not: 'RETIRED' } },
      });
      res.json({ type: 'LOCATION', classified, data: location });
      return;
    }

    if (classified.type === 'PALLET_LPN') {
      const pallet = await prisma.pallet.findUnique({
        where: { lpn: classified.normalized },
        include: {
          location: true,
          lines: {
            include: {
              product: { include: { barcodes: true } },
              containerOrder: { include: { client: true, country: true } },
              lot: true,
            },
          },
        },
      });
      res.json({ type: 'PALLET', classified, data: pallet });
      return;
    }

    if (classified.type === 'FG_QR' && classified.fgData) {
      const product = classified.fgData.productCode
        ? await prisma.product.findFirst({
            where: { itemCode: { startsWith: classified.fgData.productCode.slice(0, 5) } },
            include: { barcodes: true },
          })
        : null;
      const container = classified.fgData.contNo
        ? await prisma.containerOrder.findUnique({
            where: { contNo: classified.fgData.contNo },
            include: { client: true, country: true },
          })
        : null;
      res.json({
        type: 'FG_QR',
        classified,
        data: { parsed: classified.fgData, product, container },
      });
      return;
    }

    if (classified.type === 'ITF14' || classified.type === 'EAN13') {
      const bc = await prisma.productBarcode.findUnique({
        where: { barcode: classified.normalized },
        include: { product: { include: { barcodes: true } } },
      });
      res.json({
        type: bc ? 'PRODUCT' : 'UNKNOWN',
        classified,
        data: bc?.product ?? null,
      });
      return;
    }

    if (classified.type === 'LOADER_PRODUCT_ID') {
      const product = await prisma.product.findUnique({
        where: { loaderCode: classified.normalized },
        include: { barcodes: true },
      });
      res.json({ type: product ? 'PRODUCT' : 'UNKNOWN', classified, data: product });
      return;
    }

    // Fallback: match by itemCode or FG pallet number
    const byItem = await prisma.product.findFirst({
      where: { itemCode: classified.normalized },
      include: { barcodes: true },
    });
    if (byItem) {
      res.json({ type: 'PRODUCT', classified, data: byItem });
      return;
    }

    res.json({ type: 'UNKNOWN', classified, data: null });
  }),
);

scanRouter.post(
  '/ocr/fg-label',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rawText } = ocrFgLabelSchema.parse(req.body);
    const parsed = parseFgLabelText(rawText);

    const product = parsed.productCode
      ? await prisma.product.findFirst({
          where: {
            OR: [
              { itemCode: parsed.productCode },
              { itemCode: { startsWith: parsed.productCode.slice(0, 5) } },
            ],
          },
          include: { barcodes: true },
        })
      : null;

    const container = parsed.contNo
      ? await prisma.containerOrder.findUnique({
          where: { contNo: parsed.contNo },
          include: { client: true, country: true },
        })
      : null;

    const duplicatePallet = parsed.palletNo
      ? await prisma.pallet.findFirst({
          where: { fgPalletNo: parsed.palletNo, status: { in: ['STORED', 'RESERVED', 'STAGED'] } },
          include: { location: true },
        })
      : null;

    res.json({
      fields: parsed,
      matchedProduct: product,
      matchedContainer: container,
      duplicateWarning: duplicatePallet
        ? {
            palletLpn: duplicatePallet.lpn,
            locationCode: duplicatePallet.location?.code ?? 'Unassigned',
          }
        : null,
    });
  }),
);
