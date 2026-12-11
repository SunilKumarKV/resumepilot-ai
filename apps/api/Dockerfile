FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install --no-install-recommends -y ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --chown=node:node apps/web/package.json ./apps/web/
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"

RUN chown node:node /app
USER node
RUN pnpm --filter @resumepilot/api install --frozen-lockfile

COPY --chown=node:node apps/api ./apps/api
RUN pnpm --filter @resumepilot/api build

ENV NODE_ENV=production
WORKDIR /app/apps/api
CMD ["node", "dist/main.js"]
