# syntax=docker/dockerfile:1
FROM node:24-slim

ARG PSB_UI_BASE=/admin/

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@12.14.0 --activate \
  && git config --system safe.directory /srv/psb/project \
  && git config --system user.name "PSB Studio" \
  && git config --system user.email "psb@localhost" \
  && git config --system commit.gpgsign false

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json tsconfig.json ./
COPY packages ./packages
COPY apps ./apps
COPY .agents ./.agents

RUN pnpm install --frozen-lockfile \
  && PSB_UI_BASE=${PSB_UI_BASE} NODE_ENV=production pnpm --filter @psb/studio build \
  && mkdir -p /srv/psb/project /srv/psb/web

ENV NODE_ENV=production \
    PSB_RUNTIME_MODE=server \
    PSB_AUTH_MODE=server-session \
    PSB_STUDIO_HOST=0.0.0.0 \
    PSB_STUDIO_PORT=4318 \
    PSB_UI_BASE=${PSB_UI_BASE} \
    PSB_UI_DIR=/app/apps/studio/dist \
    PSB_PROJECT_ROOT=/srv/psb/project \
    PSB_WEB_ROOT=/srv/psb/web \
    PSB_KEEP_RELEASES=3 \
    PSB_MAX_UPLOAD_FILE_BYTES=104857600

EXPOSE 4318

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4318/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "apps/studio/scripts/serve.mjs"]
