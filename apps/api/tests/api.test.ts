import { describe, expect, it, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();
let token = '';
let fg1Id = '';
let sessionId = '';

describe('Basilur WMS API integration tests', () => {
  beforeAll(async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', pin: '1234' });
    expect(loginRes.status).toBe(200);
    token = loginRes.body.accessToken;
  });

  it('returns health check', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('lists seeded warehouses and published map with 3 unified bays', async () => {
    const whRes = await request(app)
      .get('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`);
    expect(whRes.status).toBe(200);
    const fg1 = whRes.body.warehouses.find((w: { code: string }) => w.code === 'FG1');
    expect(fg1).toBeTruthy();
    fg1Id = fg1.id;

    const mapRes = await request(app)
      .get(`/api/v1/warehouses/${fg1Id}/map`)
      .set('Authorization', `Bearer ${token}`);
    expect(mapRes.status).toBe(200);
    expect(mapRes.body.bays).toHaveLength(3);
    expect(mapRes.body.locations.length).toBeGreaterThan(100);
  });

  it('resolves real Basilur ITF-14 barcode and parses QA/DOC/025 FG label OCR text', async () => {
    const scanRes = await request(app)
      .post('/api/v1/scan/resolve')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: '14792252956541' });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.type).toBe('PRODUCT');
    expect(scanRes.body.data.itemCode).toBe('72881');

    const ocrRes = await request(app)
      .post('/api/v1/ocr/fg-label')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawText: 'Pallet No : 68134\nCont# Job# Product Qty\nRU16-19-26 48 70290-01 98',
      });
    expect(ocrRes.status).toBe(200);
    expect(ocrRes.body.fields.contNo).toBe('RU16-19-26');
    expect(ocrRes.body.matchedContainer.contNo).toBe('RU16-19-26');
    expect(ocrRes.body.matchedProduct.itemCode).toBe('70290-01');
  });

  it('searches stock by container RU16-19-26 and computes country rearrangement preview', async () => {
    const stockRes = await request(app)
      .get(`/api/v1/stock?warehouseId=${fg1Id}&q=RU16-19-26`)
      .set('Authorization', `Bearer ${token}`);
    expect(stockRes.status).toBe(200);
    expect(stockRes.body.count).toBeGreaterThanOrEqual(5);

    const planRes = await request(app)
      .get(`/api/v1/rearrange/preview/${fg1Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(planRes.status).toBe(200);
    expect(planRes.body.preview.mixedPalletsToSplit).toBeGreaterThanOrEqual(3);
    expect(planRes.body.preview.afterAlignmentPct).toBeGreaterThan(
      planRes.body.preview.beforeAlignmentPct,
    );
  });

  it('returns active stock count summary with KPIs, exceptions, and country totals', async () => {
    const sessionsRes = await request(app)
      .get(`/api/v1/count-sessions?warehouseId=${fg1Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(sessionsRes.status).toBe(200);
    sessionId = sessionsRes.body.sessions[0].id;

    const summaryRes = await request(app)
      .get(`/api/v1/count-sessions/${sessionId}/summary`)
      .set('Authorization', `Bearer ${token}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.kpis.palletsRecorded).toBeGreaterThan(15);
    expect(summaryRes.body.countryTotals.length).toBeGreaterThanOrEqual(3);
  });
});
