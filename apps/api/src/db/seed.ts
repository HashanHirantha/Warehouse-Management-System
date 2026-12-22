import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_ALLOCATION_WEIGHTS,
  generateSlotsForElement,
  type LayoutElementInput,
} from '@basilur/shared';

const prisma = new PrismaClient();

async function seed() {
  console.log('Seeding Basilur Tea WMS database...');

  // 1. Users
  const pinHash = await bcrypt.hash('1234', 10);
  const users = [
    { username: 'admin', fullName: 'S. Perera', role: 'ADMIN' },
    { username: 'supervisor', fullName: 'N. Silva', role: 'SUPERVISOR' },
    { username: 'kamal', fullName: 'Kamal Bandara', role: 'COUNTER' },
    { username: 'nimal', fullName: 'Nimal Fernando', role: 'COUNTER' },
    { username: 'ruwan', fullName: 'Ruwan Kumara', role: 'COUNTER' },
    { username: 'viewer', fullName: 'Loading Team', role: 'VIEWER' },
  ];

  const userMap = new Map<string, string>();
  for (const u of users) {
    const rec = await prisma.user.upsert({
      where: { username: u.username },
      update: { fullName: u.fullName, role: u.role },
      create: { ...u, pinHash },
    });
    userMap.set(u.username, rec.id);
  }

  // 2. Countries
  const countries = [
    { iso2: 'RU', name: 'Russia', color: '#10B981' },
    { iso2: 'US', name: 'USA', color: '#3B82F6' },
    { iso2: 'DE', name: 'Germany', color: '#F59E0B' },
    { iso2: 'PL', name: 'Poland', color: '#8B5CF6' },
    { iso2: 'GB', name: 'United Kingdom', color: '#0EA5E9' },
  ];
  for (const c of countries) {
    await prisma.country.upsert({ where: { iso2: c.iso2 }, update: c, create: c });
  }

  // 3. Clients & Container Orders (matching real sample photos)
  const clientsData = [
    { code: 'CLI-RU01', name: 'Basilur Russia Trade LLC', countryIso2: 'RU' },
    { code: 'CLI-RU02', name: 'Moscow Tea House', countryIso2: 'RU' },
    { code: 'CLI-US01', name: 'Basilur North America Inc.', countryIso2: 'US' },
    { code: 'CLI-DE01', name: 'Hamburg Tea Imports GmbH', countryIso2: 'DE' },
    { code: 'CLI-PL01', name: 'Warsaw Fine Tea Sp. z o.o.', countryIso2: 'PL' },
  ];
  const clientMap = new Map<string, string>();
  for (const cl of clientsData) {
    const rec = await prisma.client.upsert({
      where: { code: cl.code },
      update: cl,
      create: cl,
    });
    clientMap.set(cl.code, rec.id);
  }

  const containersData = [
    {
      contNo: 'RU16-19-26',
      clientCode: 'CLI-RU01',
      countryIso2: 'RU',
      dueDate: new Date('2026-12-28T00:00:00Z'),
      status: 'OPEN',
    },
    {
      contNo: 'RU16-20-26',
      clientCode: 'CLI-RU02',
      countryIso2: 'RU',
      dueDate: new Date('2027-01-05T00:00:00Z'),
      status: 'OPEN',
    },
    {
      contNo: 'US10-10-26',
      clientCode: 'CLI-US01',
      countryIso2: 'US',
      dueDate: new Date('2026-12-22T00:00:00Z'),
      status: 'LOADING',
    },
    {
      contNo: 'DE12-04-26',
      clientCode: 'CLI-DE01',
      countryIso2: 'DE',
      dueDate: new Date('2027-01-10T00:00:00Z'),
      status: 'OPEN',
    },
    {
      contNo: 'PL08-11-26',
      clientCode: 'CLI-PL01',
      countryIso2: 'PL',
      dueDate: new Date('2027-01-14T00:00:00Z'),
      status: 'OPEN',
    },
  ];
  const containerMap = new Map<string, string>();
  for (const co of containersData) {
    const rec = await prisma.containerOrder.upsert({
      where: { contNo: co.contNo },
      update: { status: co.status, dueDate: co.dueDate },
      create: {
        contNo: co.contNo,
        clientId: clientMap.get(co.clientCode)!,
        countryIso2: co.countryIso2,
        dueDate: co.dueDate,
        status: co.status,
      },
    });
    containerMap.set(co.contNo, rec.id);
  }

  // 4. Products & Real ITF-14 Barcodes (from Basilur sample photos)
  const productsData = [
    {
      itemCode: '72881',
      loaderCode: 'FGMF-72881-00-MC-000-00',
      description: 'Magic Fruits — Earl Grey & Mandarin (String & Tag)',
      range: 'Magic Fruits',
      packConfig: '1.5g x 25ST x 12',
      netWtKg: 0.45,
      grossWtKg: 0.976,
      cartonsPerPallet: 98,
      barcodes: [{ barcode: '14792252956541', type: 'ITF14', level: 'CARTON' }],
    },
    {
      itemCode: '70940',
      loaderCode: 'FGMF-70940-00-MC-000-00',
      description: 'Magic Fruits — Mandarin Tin Caddy (Russian)',
      range: 'Magic Fruits',
      packConfig: '2g x 20 x 12',
      netWtKg: 0.48,
      grossWtKg: 1.04,
      cartonsPerPallet: 84,
      barcodes: [{ barcode: '24792252924851', type: 'ITF14', level: 'CARTON' }],
    },
    {
      itemCode: '70290-01',
      loaderCode: 'FGBL-70290-01-MC-000-00',
      description: 'Basilur Specialty Ceylon Export Carton',
      range: 'Specialty Classics',
      packConfig: '2g x 25 x 12',
      netWtKg: 0.6,
      grossWtKg: 0.92,
      cartonsPerPallet: 98,
      barcodes: [{ barcode: '14792252902908', type: 'ITF14', level: 'CARTON' }],
    },
    {
      itemCode: '71703',
      loaderCode: 'FGVB-71703-00-MC-000-00',
      description: 'Vintage Blossoms — Ceylon Tea Export',
      range: 'Vintage Blossoms',
      packConfig: '1.5g x 20 x 12',
      netWtKg: 0.6,
      grossWtKg: 0.87,
      cartonsPerPallet: 90,
      barcodes: [{ barcode: '14792252917032', type: 'ITF14', level: 'CARTON' }],
    },
    {
      itemCode: '70481',
      loaderCode: 'FGIT-70481-00-MC-000-00',
      description: 'Island of Tea — Gold Edition',
      range: 'Island of Tea',
      packConfig: '2g x 25 x 12',
      netWtKg: 0.6,
      grossWtKg: 0.95,
      cartonsPerPallet: 80,
      barcodes: [{ barcode: '14792252904810', type: 'ITF14', level: 'CARTON' }],
    },
    {
      itemCode: '30115',
      loaderCode: 'FGPR10BL-30115-00-MC-000-00',
      description: 'Premium Black Leaf — Export Master Carton',
      range: 'Premium Black',
      packConfig: '100g x 12',
      netWtKg: 1.2,
      grossWtKg: 1.65,
      cartonsPerPallet: 72,
      barcodes: [{ barcode: '20879855004112', type: 'ITF14', level: 'CARTON' }],
    },
  ];

  const productMap = new Map<string, string>();
  for (const p of productsData) {
    const { barcodes, ...fields } = p;
    const rec = await prisma.product.upsert({
      where: { itemCode: p.itemCode },
      update: fields,
      create: fields,
    });
    productMap.set(p.itemCode, rec.id);
    for (const bc of barcodes) {
      await prisma.productBarcode.upsert({
        where: { barcode: bc.barcode },
        update: { productId: rec.id },
        create: { productId: rec.id, ...bc },
      });
    }
  }

  // 5. Lots (including real stamps & one expired 2023 lot from sample 07!)
  const lotsData = [
    { itemCode: '72881', lotCode: 'PL32425-3', mfgDate: '2026-10-10', bestBefore: '2028-10-10' },
    { itemCode: '70290-01', lotCode: 'RU150826.4', mfgDate: '2026-10-10', bestBefore: '2030-10-10' },
    { itemCode: '70940', lotCode: 'PL322106', mfgDate: '2026-11-16', bestBefore: '2029-11-16' },
    { itemCode: '71703', lotCode: 'RU150826.4', mfgDate: '2026-10-10', bestBefore: '2030-10-10' },
    { itemCode: '70481', lotCode: 'PL31326-9', mfgDate: '2021-06-28', bestBefore: '2023-06-28' }, // EXPIRED!
    { itemCode: '30115', lotCode: 'US121526', mfgDate: '2026-12-01', bestBefore: '2029-12-01' },
  ];
  const lotMap = new Map<string, string>();
  for (const l of lotsData) {
    const productId = productMap.get(l.itemCode)!;
    const rec = await prisma.lot.upsert({
      where: { productId_lotCode: { productId, lotCode: l.lotCode } },
      update: {},
      create: {
        productId,
        lotCode: l.lotCode,
        mfgDate: new Date(l.mfgDate),
        bestBefore: new Date(l.bestBefore),
      },
    });
    lotMap.set(`${l.itemCode}:${l.lotCode}`, rec.id);
  }

  // 6. Warehouses (FG1 Main + OV1 Temporary Annex)
  const existingWh = await prisma.warehouse.findUnique({ where: { code: 'FG1' } });
  if (existingWh) {
    console.log('Warehouse FG1 already seeded — skipping layout/stock re-seed.');
    return;
  }

  const fg1 = await prisma.warehouse.create({
    data: {
      code: 'FG1',
      name: 'FG Store 1 — Mulleriyawa North',
      address: 'No. 143/6, Weediyabandara Mawatha, Mulleriyawa North, Angoda, Sri Lanka',
      widthM: 39,
      lengthM: 27,
      defaultPalletWM: 1.2,
      defaultPalletLM: 1.0,
    },
  });

  const ov1 = await prisma.warehouse.create({
    data: {
      code: 'OV1',
      name: 'Overflow Annex — Building 2',
      address: 'Angoda Premises — Temporary Export Annex',
      widthM: 26,
      lengthM: 18,
      defaultPalletWM: 1.2,
      defaultPalletLM: 1.0,
    },
  });

  // Allocation rules for FG1
  for (const [rule, weight] of Object.entries(DEFAULT_ALLOCATION_WEIGHTS)) {
    await prisma.allocationRule.create({
      data: { warehouseId: fg1.id, rule, weight, enabled: true },
    });
  }

  // Zones for FG1
  const zoneRU = await prisma.zone.create({
    data: {
      warehouseId: fg1.id,
      code: 'Z-RU',
      name: 'Russia Zone',
      color: '#10B981',
      purpose: 'COUNTRY',
      countryIso2: 'RU',
    },
  });
  const zoneUS = await prisma.zone.create({
    data: {
      warehouseId: fg1.id,
      code: 'Z-US',
      name: 'USA Zone',
      color: '#3B82F6',
      purpose: 'COUNTRY',
      countryIso2: 'US',
    },
  });
  const zoneEU = await prisma.zone.create({
    data: {
      warehouseId: fg1.id,
      code: 'Z-EU',
      name: 'EU Zone (DE / PL)',
      color: '#F59E0B',
      purpose: 'COUNTRY',
      countryIso2: 'DE',
    },
  });
  const zoneOV = await prisma.zone.create({
    data: {
      warehouseId: fg1.id,
      code: 'Z-OV',
      name: 'Overflow / Temporary',
      color: '#94A3B8',
      purpose: 'GENERAL',
    },
  });

  // 7. Published Layout Version 1 for FG1 (architecturally aligned, zero overlaps!)
  const elements: LayoutElementInput[] = [
    // Unified Receiving & Sending Bays (Add/Remove changeable per warehouse!)
    {
      stableKey: 'bay-1',
      type: 'DOCK_BAY',
      name: 'BAY 1',
      prefix: 'BAY-1',
      x: 8.5,
      y: 0.25,
      width: 5,
      height: 1.35,
      rotation: 0,
      isStorage: false,
      config: { wallEdge: 'N', linkedStagingKey: 'stg-1', bayStatus: 'ACTIVE' },
      style: {},
    },
    {
      stableKey: 'bay-2',
      type: 'DOCK_BAY',
      name: 'BAY 2',
      prefix: 'BAY-2',
      x: 21.5,
      y: 0.25,
      width: 5,
      height: 1.35,
      rotation: 0,
      isStorage: false,
      config: { wallEdge: 'N', linkedStagingKey: 'stg-2', bayStatus: 'ACTIVE' },
      style: {},
    },
    {
      stableKey: 'bay-3',
      type: 'DOCK_BAY',
      name: 'BAY 3',
      prefix: 'BAY-3',
      x: 0.25,
      y: 11.3,
      width: 1.35,
      height: 5,
      rotation: 0,
      isStorage: false,
      config: { wallEdge: 'W', linkedStagingKey: 'stg-3', bayStatus: 'ACTIVE' },
      style: {},
    },
    // Bay Staging Areas (clean spacing beneath each bay)
    {
      stableKey: 'stg-1',
      type: 'STAGING',
      name: 'STG-1',
      prefix: 'STG1',
      x: 7,
      y: 2.9,
      width: 8,
      height: 2.6,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 2,
        cols: 5,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: {},
    },
    {
      stableKey: 'stg-2',
      type: 'STAGING',
      name: 'STG-2',
      prefix: 'STG2',
      x: 20,
      y: 2.9,
      width: 8,
      height: 2.6,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 2,
        cols: 5,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: {},
    },
    {
      stableKey: 'stg-3',
      type: 'STAGING',
      name: 'STG-3',
      prefix: 'STG3',
      x: 2.6,
      y: 10.6,
      width: 2.8,
      height: 6.4,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 4,
        cols: 2,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: {},
    },
    // Forklift Path
    {
      stableKey: 'path-main',
      type: 'PATH',
      name: 'FORKLIFT PATH',
      prefix: '',
      x: 2.6,
      y: 6.3,
      width: 34.4,
      height: 2.0,
      rotation: 0,
      isStorage: false,
      config: {},
      style: {},
    },
    // Block A — Russia Zone (6 rows x 8 cols = 48 floor slots)
    {
      stableKey: 'blk-a',
      type: 'FLOOR_BLOCK',
      name: 'Block A · Russia',
      prefix: 'A',
      x: 6.6,
      y: 9.8,
      width: 11.2,
      height: 8.4,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 6,
        cols: 8,
        levels: 1,
        zoneId: zoneRU.id,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#10B981' },
    },
    // Block B — USA Zone (6 rows x 8 cols = 48 slots, 1 pillar blocked at 4-6)
    {
      stableKey: 'blk-b',
      type: 'FLOOR_BLOCK',
      name: 'Block B · USA',
      prefix: 'B',
      x: 19.0,
      y: 9.8,
      width: 11.2,
      height: 8.4,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 6,
        cols: 8,
        levels: 1,
        zoneId: zoneUS.id,
        blockedCells: ['4-6'],
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#3B82F6' },
    },
    // Rack R1 — EU Zone (6 rows x 2 cols = 12 slots)
    {
      stableKey: 'rack-r1',
      type: 'RACK',
      name: 'Rack R1 · EU',
      prefix: 'R1',
      x: 31.4,
      y: 9.8,
      width: 5.6,
      height: 8.4,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 6,
        cols: 2,
        levels: 1,
        zoneId: zoneEU.id,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#F59E0B' },
    },
    // Overflow OV (3 rows x 6 cols = 18 slots — aligned with Block A)
    {
      stableKey: 'blk-ov',
      type: 'OVERFLOW',
      name: 'Overflow OV',
      prefix: 'OV',
      x: 6.6,
      y: 19.8,
      width: 11.2,
      height: 4.8,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 3,
        cols: 6,
        levels: 1,
        zoneId: zoneOV.id,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#F59E0B' },
    },
    // Block C — EU Floor (3 rows x 6 cols = 18 slots — aligned with Block B)
    {
      stableKey: 'blk-c',
      type: 'FLOOR_BLOCK',
      name: 'Block C · EU',
      prefix: 'C',
      x: 19.0,
      y: 19.8,
      width: 11.2,
      height: 4.8,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 3,
        cols: 6,
        levels: 1,
        zoneId: zoneEU.id,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#F59E0B' },
    },
    // Quarantine Q (2 rows x 2 cols = 4 slots — aligned with Rack R1)
    {
      stableKey: 'blk-q',
      type: 'QUARANTINE',
      name: 'Quarantine Q',
      prefix: 'Q',
      x: 31.4,
      y: 19.8,
      width: 5.6,
      height: 4.8,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 2,
        cols: 2,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#EF4444' },
    },
  ];

  const v1 = await prisma.layoutVersion.create({
    data: {
      warehouseId: fg1.id,
      versionNo: 1,
      status: 'PUBLISHED',
      notes: 'Initial published layout for Basilur FG Store 1',
      createdById: userMap.get('admin'),
      publishedAt: new Date(),
    },
  });

  const locationMap = new Map<string, string>();
  for (const el of elements) {
    await prisma.layoutElement.create({
      data: {
        layoutVersionId: v1.id,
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
        configJson: JSON.stringify(el.config),
        styleJson: JSON.stringify(el.style),
      },
    });

    if (el.type === 'DOCK_BAY') {
      await prisma.dockBay.create({
        data: {
          warehouseId: fg1.id,
          elementStableKey: el.stableKey,
          code: el.prefix || el.name,
          name: el.name,
          wallEdge: el.config.wallEdge ?? 'N',
          widthM: Math.max(el.width, el.height),
          linkedStagingElementKey: el.config.linkedStagingKey ?? null,
          status: 'ACTIVE',
          currentActivity: 'IDLE',
          currentContainerOrderId: null,
          firstVersion: 1,
        },
      });
    }

    const generated = generateSlotsForElement(el);
    for (const s of generated) {
      const loc = await prisma.location.create({
        data: {
          warehouseId: fg1.id,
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
      locationMap.set(loc.code, loc.id);
    }
  }

  // Also seed a simple 1-bay published layout on OV1 Overflow Annex so switching warehouses works right away
  const ovV1 = await prisma.layoutVersion.create({
    data: {
      warehouseId: ov1.id,
      versionNo: 1,
      status: 'PUBLISHED',
      notes: 'Overflow Annex v1 with 1 unified bay',
      createdById: userMap.get('admin'),
      publishedAt: new Date(),
    },
  });
  const ovElements: LayoutElementInput[] = [
    {
      stableKey: 'ov-bay-1',
      type: 'DOCK_BAY',
      name: 'BAY 1',
      prefix: 'BAY-1',
      x: 9,
      y: 0.4,
      width: 5,
      height: 1.4,
      rotation: 0,
      isStorage: false,
      config: { wallEdge: 'N', bayStatus: 'ACTIVE' },
      style: {},
    },
    {
      stableKey: 'ov-blk-x',
      type: 'OVERFLOW',
      name: 'Annex Block X',
      prefix: 'X',
      x: 3,
      y: 4,
      width: 18,
      height: 10,
      rotation: 0,
      isStorage: true,
      config: {
        rows: 5,
        cols: 8,
        levels: 1,
        numbering: { startRow: 1, startCol: 1, direction: 'LTR', rowStyle: 'NUM', pad: 2 },
      },
      style: { color: '#F59E0B' },
    },
  ];
  for (const el of ovElements) {
    await prisma.layoutElement.create({
      data: {
        layoutVersionId: ovV1.id,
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
        configJson: JSON.stringify(el.config),
        styleJson: JSON.stringify(el.style),
      },
    });
    if (el.type === 'DOCK_BAY') {
      await prisma.dockBay.create({
        data: {
          warehouseId: ov1.id,
          elementStableKey: el.stableKey,
          code: 'BAY-1',
          name: 'BAY 1',
          wallEdge: 'N',
          widthM: 5,
          status: 'ACTIVE',
          currentActivity: 'IDLE',
          firstVersion: 1,
        },
      });
    }
    for (const s of generateSlotsForElement(el)) {
      await prisma.location.create({
        data: {
          warehouseId: ov1.id,
          elementStableKey: s.elementStableKey,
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
  }

  // 8. Seed realistic messy inventory in FG1 (mix of RU, US, DE, PL + 3 Mixed Pallets + 1 Expired 2023 lot!)
  interface SeedPallet {
    lpn: string;
    fgPalletNo: string;
    slotCode: string;
    lines: Array<{
      itemCode: string;
      contNo: string;
      jobNo: string;
      lotCode: string;
      qty: number;
    }>;
  }

  const seedPallets: SeedPallet[] = [
    // Russia stock in Block A (aligned)
    {
      lpn: 'P-000123',
      fgPalletNo: '68134',
      slotCode: 'A-03-04',
      lines: [{ itemCode: '72881', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'PL32425-3', qty: 98 }],
    },
    {
      lpn: 'P-000124',
      fgPalletNo: '68135',
      slotCode: 'A-01-01',
      lines: [{ itemCode: '70290-01', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'RU150826.4', qty: 98 }],
    },
    {
      lpn: 'P-000125',
      fgPalletNo: '68136',
      slotCode: 'A-01-02',
      lines: [{ itemCode: '70940', contNo: 'RU16-19-26', jobNo: '49', lotCode: 'PL322106', qty: 84 }],
    },
    {
      lpn: 'P-000126',
      fgPalletNo: '68137',
      slotCode: 'A-02-01',
      lines: [{ itemCode: '71703', contNo: 'RU16-20-26', jobNo: '51', lotCode: 'RU150826.4', qty: 90 }],
    },
    {
      lpn: 'P-000127',
      fgPalletNo: '68138',
      slotCode: 'A-04-02',
      lines: [{ itemCode: '72881', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'PL32425-3', qty: 98 }],
    },
    // Misplaced USA & EU pallets sitting inside Block A (needs re-arrangement!)
    {
      lpn: 'P-000145',
      fgPalletNo: '68150',
      slotCode: 'A-01-03',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '14', lotCode: 'US121526', qty: 72 }],
    },
    {
      lpn: 'P-000146',
      fgPalletNo: '68151',
      slotCode: 'A-02-03',
      lines: [{ itemCode: '72881', contNo: 'DE12-04-26', jobNo: '22', lotCode: 'PL32425-3', qty: 80 }],
    },
    {
      lpn: 'P-000147',
      fgPalletNo: '68152',
      slotCode: 'A-03-02',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '15', lotCode: 'US121526', qty: 72 }],
    },
    {
      lpn: 'P-000148',
      fgPalletNo: '68153',
      slotCode: 'A-05-05',
      lines: [{ itemCode: '71703', contNo: 'PL08-11-26', jobNo: '31', lotCode: 'RU150826.4', qty: 64 }],
    },
    // Mixed Pallet #1 in Block A (RU + US on same pallet!)
    {
      lpn: 'P-000117',
      fgPalletNo: '68120',
      slotCode: 'A-01-04',
      lines: [
        { itemCode: '72881', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'PL32425-3', qty: 42 },
        { itemCode: '30115', contNo: 'US10-10-26', jobNo: '14', lotCode: 'US121526', qty: 30 },
      ],
    },
    // Block B — USA Zone (aligned + misplaced RU/DE + Mixed #2 + Expired 2023 lot!)
    {
      lpn: 'P-000130',
      fgPalletNo: '68140',
      slotCode: 'B-01-02',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '14', lotCode: 'US121526', qty: 72 }],
    },
    {
      lpn: 'P-000131',
      fgPalletNo: '68141',
      slotCode: 'B-02-04',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '15', lotCode: 'US121526', qty: 72 }],
    },
    // Mixed Pallet #2 in Block B
    {
      lpn: 'P-000118',
      fgPalletNo: '68121',
      slotCode: 'B-01-03',
      lines: [
        { itemCode: '70940', contNo: 'RU16-20-26', jobNo: '52', lotCode: 'PL322106', qty: 40 },
        { itemCode: '72881', contNo: 'DE12-04-26', jobNo: '22', lotCode: 'PL32425-3', qty: 36 },
      ],
    },
    // Misplaced Russia pallets in Block B (so RU16-19-26 search lights up both A & B!)
    {
      lpn: 'P-000132',
      fgPalletNo: '68142',
      slotCode: 'B-03-04',
      lines: [{ itemCode: '70290-01', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'RU150826.4', qty: 98 }],
    },
    {
      lpn: 'P-000133',
      fgPalletNo: '68143',
      slotCode: 'B-04-02',
      lines: [{ itemCode: '70940', contNo: 'RU16-19-26', jobNo: '49', lotCode: 'PL322106', qty: 84 }],
    },
    {
      lpn: 'P-000134',
      fgPalletNo: '68144',
      slotCode: 'B-03-07',
      lines: [{ itemCode: '72881', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'PL32425-3', qty: 96 }],
    },
    // Expired 2023 lot from real photo 07 at B-05-01!
    {
      lpn: 'P-000139',
      fgPalletNo: '68009',
      slotCode: 'B-05-01',
      lines: [{ itemCode: '70481', contNo: 'DE12-04-26', jobNo: '19', lotCode: 'PL31326-9', qty: 55 }],
    },
    // Rack R1 — EU + misplaced US/RU
    {
      lpn: 'P-000150',
      fgPalletNo: '68160',
      slotCode: 'R1-01-01',
      lines: [{ itemCode: '72881', contNo: 'DE12-04-26', jobNo: '22', lotCode: 'PL32425-3', qty: 80 }],
    },
    {
      lpn: 'P-000152',
      fgPalletNo: '68162',
      slotCode: 'R1-02-01',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '16', lotCode: 'US121526', qty: 68 }],
    },
    {
      lpn: 'P-000153',
      fgPalletNo: '68163',
      slotCode: 'R1-03-02',
      lines: [{ itemCode: '71703', contNo: 'RU16-20-26', jobNo: '53', lotCode: 'RU150826.4', qty: 90 }],
    },
    // Overflow OV — stock waiting to be moved into Country zones
    {
      lpn: 'P-000151',
      fgPalletNo: '68161',
      slotCode: 'OV-01-02',
      lines: [{ itemCode: '70940', contNo: 'RU16-20-26', jobNo: '52', lotCode: 'PL322106', qty: 84 }],
    },
    {
      lpn: 'P-000154',
      fgPalletNo: '68164',
      slotCode: 'OV-01-03',
      lines: [{ itemCode: '30115', contNo: 'US10-10-26', jobNo: '16', lotCode: 'US121526', qty: 70 }],
    },
    // Mixed Pallet #3 in Block C
    {
      lpn: 'P-000119',
      fgPalletNo: '68122',
      slotCode: 'C-01-02',
      lines: [
        { itemCode: '72881', contNo: 'DE12-04-26', jobNo: '22', lotCode: 'PL32425-3', qty: 45 },
        { itemCode: '71703', contNo: 'RU16-19-26', jobNo: '48', lotCode: 'RU150826.4', qty: 40 },
      ],
    },
    {
      lpn: 'P-000155',
      fgPalletNo: '68165',
      slotCode: 'C-01-01',
      lines: [{ itemCode: '72881', contNo: 'DE12-04-26', jobNo: '23', lotCode: 'PL32425-3', qty: 88 }],
    },
    {
      lpn: 'P-000156',
      fgPalletNo: '68166',
      slotCode: 'C-02-01',
      lines: [{ itemCode: '70481', contNo: 'PL08-11-26', jobNo: '31', lotCode: 'PL32425-3', qty: 76 }],
    },
  ];

  const kamalId = userMap.get('kamal')!;
  const nimalId = userMap.get('nimal')!;
  const ruwanId = userMap.get('ruwan')!;

  const palletIdByLpn = new Map<string, string>();
  for (const sp of seedPallets) {
    const locId = locationMap.get(sp.slotCode);
    if (!locId) continue;
    const distinctConts = new Set(sp.lines.map((l) => l.contNo));
    const pallet = await prisma.pallet.create({
      data: {
        lpn: sp.lpn,
        fgPalletNo: sp.fgPalletNo,
        locationId: locId,
        status: 'STORED',
        isMixed: distinctConts.size > 1,
        createdFrom: 'COUNT',
      },
    });
    palletIdByLpn.set(sp.lpn, pallet.id);

    for (const line of sp.lines) {
      const productId = productMap.get(line.itemCode)!;
      const containerOrderId = containerMap.get(line.contNo)!;
      const lotId = lotMap.get(`${line.itemCode}:${line.lotCode}`) ?? null;
      const pl = await prisma.palletLine.create({
        data: {
          palletId: pallet.id,
          productId,
          containerOrderId,
          jobNo: line.jobNo,
          lotId,
          qtyCartons: line.qty,
        },
      });
      await prisma.stockMovement.create({
        data: {
          type: 'COUNT_ADJ',
          palletLineId: pl.id,
          productId,
          containerOrderId,
          toLocationId: locId,
          qtyDelta: line.qty,
          refType: 'SEED',
          userId: kamalId,
          reason: 'Initial baseline stock seed',
        },
      });
    }
  }

  // 9. Active Stock Count Session ("Full Stock Count — Dec 2026")
  const session = await prisma.countSession.create({
    data: {
      warehouseId: fg1.id,
      name: 'Full Stock Count — Dec 2026',
      type: 'FULL',
      blind: false,
      status: 'ACTIVE',
      startedAt: new Date(Date.now() - 1000 * 60 * 140),
      createdById: userMap.get('supervisor'),
    },
  });

  const allFg1Locations = await prisma.location.findMany({
    where: { warehouseId: fg1.id, status: 'ACTIVE', type: { in: ['NORMAL', 'OVERFLOW'] } },
    orderBy: { code: 'asc' },
  });

  const occupiedCodes = new Set(seedPallets.map((p) => p.slotCode));
  for (let i = 0; i < allFg1Locations.length; i++) {
    const loc = allFg1Locations[i];
    let status: string = 'PENDING';
    let lockedByName: string | null = null;
    let lockedById: string | null = null;

    if (loc.code === 'A-03-07') {
      status = 'IN_PROGRESS';
      lockedByName = 'Kamal';
      lockedById = kamalId;
    } else if (loc.code === 'B-02-05') {
      status = 'IN_PROGRESS';
      lockedByName = 'Nimal';
      lockedById = nimalId;
    } else if (loc.code === 'B-05-01') {
      status = 'RECOUNT';
    } else if (occupiedCodes.has(loc.code)) {
      status = 'DONE';
    } else if (i % 3 !== 0) {
      status = 'EMPTY';
    }

    await prisma.countLocationStatus.create({
      data: {
        sessionId: session.id,
        locationId: loc.id,
        status,
        lockedByName,
        lockedById,
        lockedAt: lockedById ? new Date() : null,
        doneById: status === 'DONE' || status === 'EMPTY' ? (i % 2 === 0 ? kamalId : ruwanId) : null,
        doneAt: status === 'DONE' || status === 'EMPTY' ? new Date(Date.now() - i * 45000) : null,
      },
    });
  }

  // Seed recent count entries so the Live Activity Feed looks immediately alive!
  const feedSamples = [
    { lpn: 'P-000123', userId: kamalId, minsAgo: 2 },
    { lpn: 'P-000131', userId: nimalId, minsAgo: 4 },
    { lpn: 'P-000124', userId: kamalId, minsAgo: 7 },
    { lpn: 'P-000132', userId: ruwanId, minsAgo: 11 },
    { lpn: 'P-000118', userId: nimalId, minsAgo: 15 },
    { lpn: 'P-000139', userId: ruwanId, minsAgo: 22 },
  ];

  for (const fs of feedSamples) {
    const sp = seedPallets.find((p) => p.lpn === fs.lpn);
    if (!sp) continue;
    const locId = locationMap.get(sp.slotCode)!;
    const totalCartons = sp.lines.reduce((s, l) => s + l.qty, 0);
    await prisma.countEntry.create({
      data: {
        clientUuid: `seed-${fs.lpn}`,
        sessionId: session.id,
        locationId: locId,
        palletId: palletIdByLpn.get(fs.lpn)!,
        fgPalletNo: sp.fgPalletNo,
        lpn: sp.lpn,
        source: 'OCR',
        ocrConfidence: 0.98,
        totalCartons,
        linesJson: JSON.stringify(sp.lines),
        userId: fs.userId,
        createdAt: new Date(Date.now() - fs.minsAgo * 60000),
      },
    });
  }

  console.log(
    `Seed complete! Warehouses: 2, Products: ${productsData.length}, Containers: ${containersData.length}, Pallets: ${seedPallets.length}, Active Count Session: "${session.name}".`,
  );
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
