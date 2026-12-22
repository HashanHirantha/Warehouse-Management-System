# ==============================================================================
# Basilur WMS — Node.js API Dockerfile (Multi-stage, Slim Production Image)
# ==============================================================================

FROM node:22-slim AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.16.1

WORKDIR /app

# Copy all workspace manifests so pnpm --frozen-lockfile matches pnpm-lock.yaml
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

# Install ONLY shared + api workspace dependencies
RUN pnpm --filter @basilur/shared --filter @basilur/api install --frozen-lockfile

# Copy source code and build shared + Prisma client + API
COPY packages/shared packages/shared
COPY apps/api apps/api

RUN pnpm --filter @basilur/shared build \
  && pnpm --filter @basilur/api exec prisma generate \
  && pnpm --filter @basilur/api build

# ------------------------------------------------------------------------------
# Minimal Production Runner
# ------------------------------------------------------------------------------
FROM node:22-slim AS runner

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends openssl ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV DATABASE_URL="file:/data/basilur-wms.db"
ENV CORS_ORIGIN="*"

# Copy built artifacts and workspace node_modules (preserves pnpm symlinks + offline Prisma CLI)
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/docker-entrypoint.sh ./apps/api/docker-entrypoint.sh

# Normalize LF endings and make entrypoint executable
RUN sed -i 's/\r$//' /app/apps/api/docker-entrypoint.sh \
  && chmod +x /app/apps/api/docker-entrypoint.sh \
  && mkdir -p /data

WORKDIR /app/apps/api

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://localhost:4000/api/v1/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
