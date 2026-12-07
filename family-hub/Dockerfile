# syntax=docker/dockerfile:1.7
# Family Hub — two targets from one build:
#   docker build --target app    -t family-hub-app .     (Next.js standalone server)
#   docker build --target worker -t family-hub-worker .  (background job worker)
# NEXT_PUBLIC_* values are compiled into the browser bundle, so pass them as build args.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml .npmrc ./
# Optional: behind a TLS-intercepting proxy, pass its CA with --secret id=extra_ca,src=ca.pem
RUN --mount=type=secret,id=extra_ca,required=false --mount=type=cache,id=pnpm,target=/pnpm/store \
    sh -c 'if [ -s /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; pnpm install --frozen-lockfile'

FROM deps AS build
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_APP_VERSION=docker
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_APP_VERSION=$NEXT_PUBLIC_APP_VERSION \
    NEXT_OUTPUT=standalone
COPY . .
RUN pnpm build

FROM node:22-bookworm-slim AS app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd -r app && useradd -r -g app app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

FROM deps AS worker
ENV NODE_ENV=production
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN groupadd -r app && useradd -r -g app app
USER app
CMD ["node_modules/.bin/tsx", "--conditions=react-server", "scripts/run-worker.ts"]
