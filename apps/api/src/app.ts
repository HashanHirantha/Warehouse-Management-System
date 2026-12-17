import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { layoutRouter } from './modules/layout/layout.routes.js';
import { masterdataRouter } from './modules/masterdata/masterdata.routes.js';
import { scanRouter } from './modules/scan/scan.routes.js';
import { countingRouter } from './modules/counting/counting.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { planningRouter } from './modules/planning/planning.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'basilur-wms-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1', authRouter);
  app.use('/api/v1', layoutRouter);
  app.use('/api/v1', masterdataRouter);
  app.use('/api/v1', scanRouter);
  app.use('/api/v1', countingRouter);
  app.use('/api/v1', inventoryRouter);
  app.use('/api/v1', planningRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found', code: 'NOT_FOUND' });
  });

  app.use(errorHandler);
  return app;
}
