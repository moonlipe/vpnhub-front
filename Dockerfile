# =============================================================
# vpnhub-front — React 19 SPA + thin Node.js BFF (Alpine)
# =============================================================

FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=$BUILDPLATFORM deps AS build
WORKDIR /app
COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY openapi ./openapi
COPY src ./src
COPY server ./server
RUN npm run build

FROM --platform=$BUILDPLATFORM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    BFF_PORT=3000 \
    BFF_STATIC_DIR=/app/dist

LABEL org.opencontainers.image.description="Decoupled Frontend & BFF for VPN Hub"
LABEL vpnhub.role="front"

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e 'fetch("http://127.0.0.1:" + (process.env.BFF_PORT || 3000) + "/healthz").then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'

CMD ["node", "dist-server/index.js"]
