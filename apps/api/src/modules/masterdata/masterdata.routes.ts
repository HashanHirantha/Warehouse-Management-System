import { Router } from 'express';
import { createContainerSchema, createProductSchema } from '@basilur/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';

export const masterdataRouter = Router();

masterdataRouter.get(
  '/products',
  requireAuth,
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const products = await prisma.product.findMany({
      where: search
        ? {
            OR: [
              { itemCode: { contains: search } },
              { description: { contains: search } },
              { range: { contains: search } },
              { loaderCode: { contains: search } },
              { barcodes: { some: { barcode: { contains: search } } } },
            ],
          }
        : undefined,
      include: { barcodes: true },
      orderBy: { itemCode: 'asc' },
    });
    res.json({ products });
  }),
);

masterdataRouter.post(
  '/products',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createProductSchema.parse(req.body);
    const { barcodes, ...fields } = body;
    const product = await prisma.product.create({
      data: {
        ...fields,
        barcodes: { create: barcodes },
      },
      include: { barcodes: true },
    });
    res.status(201).json({ product });
  }),
);

masterdataRouter.get(
  '/countries',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const countries = await prisma.country.findMany({ orderBy: { name: 'asc' } });
    res.json({ countries });
  }),
);

masterdataRouter.get(
  '/clients',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const clients = await prisma.client.findMany({
      include: { country: true },
      orderBy: { name: 'asc' },
    });
    res.json({ clients });
  }),
);

masterdataRouter.get(
  '/containers',
  requireAuth,
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === 'string' ? req.query.country.toUpperCase() : undefined;
    const containers = await prisma.containerOrder.findMany({
      where: country ? { countryIso2: country } : undefined,
      include: {
        client: true,
        country: true,
        _count: { select: { palletLines: true } },
      },
      orderBy: { contNo: 'asc' },
    });
    res.json({ containers });
  }),
);

masterdataRouter.post(
  '/containers',
  requireAuth,
  requireRole('ADMIN', 'SUPERVISOR'),
  asyncHandler(async (req, res) => {
    const body = createContainerSchema.parse(req.body);
    await prisma.country.upsert({
      where: { iso2: body.countryIso2 },
      update: {},
      create: { iso2: body.countryIso2, name: body.countryIso2, color: '#64748B' },
    });

    let client = await prisma.client.findFirst({
      where: { name: body.clientName, countryIso2: body.countryIso2 },
    });
    if (!client) {
      const code = `CLI-${body.countryIso2}${Math.floor(10 + Math.random() * 89)}`;
      client = await prisma.client.create({
        data: { code, name: body.clientName, countryIso2: body.countryIso2 },
      });
    }

    const container = await prisma.containerOrder.create({
      data: {
        contNo: body.contNo,
        clientId: client.id,
        countryIso2: body.countryIso2,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
      },
      include: { client: true, country: true },
    });
    res.status(201).json({ container });
  }),
);
