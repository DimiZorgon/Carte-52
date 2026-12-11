# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/game-server/package.json ./apps/game-server/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY packages/shared ./packages/shared
COPY apps/game-server ./apps/game-server

RUN pnpm --filter @carte52/shared build && pnpm --filter @carte52/game-server build

FROM base AS prod-deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/game-server/package.json ./apps/game-server/
COPY apps/web/package.json ./apps/web/
RUN pnpm --filter @carte52/game-server --prod deploy /prod/game-server

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 gameserver

COPY --from=prod-deps --chown=gameserver:nodejs /prod/game-server/node_modules ./node_modules
COPY --from=prod-deps --chown=gameserver:nodejs /prod/game-server/package.json ./package.json
COPY --from=builder --chown=gameserver:nodejs /app/apps/game-server/dist ./dist

USER gameserver
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
