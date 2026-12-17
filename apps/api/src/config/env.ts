import 'dotenv/config';

export const env = {
  PORT: Number.parseInt(process.env.PORT ?? '4000', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  JWT_SECRET: process.env.JWT_SECRET ?? 'basilur-wms-dev-secret-change-in-production',
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? '*',
  DATABASE_URL: process.env.DATABASE_URL ?? 'file:./dev.db',
};
