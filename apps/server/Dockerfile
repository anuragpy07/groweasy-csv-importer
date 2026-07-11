# Build context is the monorepo root: `docker build -f apps/server/Dockerfile .`
# Uses pnpm's native `deploy` command to resolve the `@groweasy/shared` workspace
# dependency into a flat, self-contained `node_modules` for the final image — this avoids
# hand-rolling pnpm's symlinked workspace `node_modules` layout inside a multi-stage build.

FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.6.2 --activate
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @groweasy/shared build
RUN pnpm --filter server build
# --legacy: pnpm v10's default deploy mode requires "inject-workspace-packages=true" in
# pnpm-workspace.yaml, which isn't set here — --legacy uses the older, simpler deploy
# behavior (copy + re-resolve) that works without that opt-in.
RUN pnpm --filter server deploy --prod --legacy /repo/deploy/server

FROM node:20-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/deploy/server ./
EXPOSE 4000
USER node
CMD ["node", "dist/index.js"]
