# Build context is the monorepo root: `docker build -f apps/web/Dockerfile .`
# Uses pnpm's native `deploy` command (same technique as apps/server/Dockerfile) to resolve
# the `@groweasy/shared` workspace dependency into a flat, self-contained `node_modules` for
# the final image. Deliberately does NOT use Next's `output: "standalone"` mode — its
# build-time file-tracing step relies on creating symlinks, which fails without elevated
# privileges on Windows (including this project's primary dev environment); `pnpm deploy`
# achieves the same "minimal self-contained image" goal without that constraint.

FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.6.2 --activate
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @groweasy/shared build
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
RUN pnpm --filter web build
# --legacy: see apps/server/Dockerfile for why.
RUN pnpm --filter web deploy --prod --legacy /repo/deploy/web

FROM node:20-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/deploy/web ./
EXPOSE 3000
USER node
CMD ["node_modules/.bin/next", "start"]
