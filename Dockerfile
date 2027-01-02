# syntax=docker/dockerfile:1

# AskData CRM ChatBI — Next.js web workbench
# 构建：docker build -t askdata-web .
# 运行：docker run -p 8086:8086 -e ASKDATA_ACCESS_PASSWORD=... -v askdata-data:/app/.askdata askdata-web

FROM node:22-bookworm AS deps
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/pnpm-lock.yaml apps/web/pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

FROM node:22-bookworm AS builder
WORKDIR /app/apps/web
COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY apps/web ./
COPY semantic_models /app/semantic_models
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && pnpm run build

FROM node:22-bookworm AS runner
WORKDIR /app/apps/web
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8086 \
    ASKDATA_DATA_DIR=/app/.askdata
# standalone 产物已内联运行所需的 serverExternalPackages 之外的文件，
# 但仍需 .next/static 与 public
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./.next/static
COPY --from=builder /app/apps/web/public ./public
COPY --from=builder /app/semantic_models /app/semantic_models
RUN mkdir -p /app/.askdata && chown -R node:node /app/.askdata
USER node
EXPOSE 8086
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8086/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
