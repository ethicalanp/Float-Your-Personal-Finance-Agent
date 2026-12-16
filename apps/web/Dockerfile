# syntax=docker/dockerfile:1

FROM node:22-alpine AS deps
WORKDIR /repo
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/ui-tokens/package.json ./packages/ui-tokens/
RUN npm --prefix apps/web ci


FROM node:22-alpine AS builder
WORKDIR /repo

ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ARG NEXT_PUBLIC_APK_URL=""
ARG NEXT_PUBLIC_APK_VERSION=""
ARG NEXT_PUBLIC_APK_SHA256=""
ARG NEXT_PUBLIC_APK_SIZE_MB=""
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL} \
    NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_APK_URL=${NEXT_PUBLIC_APK_URL} \
    NEXT_PUBLIC_APK_VERSION=${NEXT_PUBLIC_APK_VERSION} \
    NEXT_PUBLIC_APK_SHA256=${NEXT_PUBLIC_APK_SHA256} \
    NEXT_PUBLIC_APK_SIZE_MB=${NEXT_PUBLIC_APK_SIZE_MB} \
    NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /repo/apps/web/node_modules ./apps/web/node_modules
COPY packages/api-client ./packages/api-client
COPY packages/ui-tokens ./packages/ui-tokens
COPY apps/web ./apps/web

RUN npm --prefix apps/web run build && mkdir -p /repo/apps/web/public


FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn* \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/public ./apps/web/public

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/web/server.js"]
