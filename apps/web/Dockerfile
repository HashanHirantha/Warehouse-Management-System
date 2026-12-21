# ==============================================================================
# Basilur WMS — React Frontend Dockerfile (Multi-stage -> Tiny Nginx Alpine)
# ==============================================================================

FROM node:22-alpine AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN npm install -g pnpm@12.16.1

WORKDIR /app

# Copy all workspace manifests so pnpm --frozen-lockfile matches pnpm-lock.yaml
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

# Install ONLY shared + web workspace dependencies
RUN pnpm --filter @basilur/shared --filter @basilur/web install --frozen-lockfile

# Copy source and build shared + Vite SPA bundle
COPY packages/shared packages/shared
COPY apps/web apps/web

RUN pnpm --filter @basilur/shared build \
  && pnpm --filter @basilur/web build

# ------------------------------------------------------------------------------
# Ultra-lightweight Nginx Runtime (~50 MB)
# ------------------------------------------------------------------------------
FROM nginx:1.27-alpine AS runner

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=20s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:80/ > /dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
