# Darkwrite server: stores the notes and serves them, with the web app, to
# every connected Darkwrite app. Build from the repository root:
#   docker build -t darkwrite-server .

FROM node:22-bookworm-slim AS build
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    CI=1
RUN npm install -g pnpm@12.3.4
WORKDIR /repo
COPY . .
# Only the server, the web app and what they build from.
RUN pnpm install --frozen-lockfile \
      --filter "@darkwrite/server..." \
      --filter "@darkwrite/frontend..." \
      --filter "darkwrite"
RUN pnpm --filter @darkwrite/common build \
 && pnpm --filter @darkwrite/i18n build \
 && pnpm --filter @darkwrite/frontend build \
 && pnpm --filter @darkwrite/server build
RUN pnpm --filter @darkwrite/server deploy --prod --legacy /out

FROM node:22-bookworm-slim
# Chat agents run on the server. Build with --build-arg AGENTS= to leave
# them out, or list other npm packages that provide an ACP agent.
ARG AGENTS="opencode-ai @agentclientprotocol/claude-agent-acp"
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && if [ -n "$AGENTS" ]; then npm install -g $AGENTS \
      && npm cache clean --force; fi
ENV NODE_ENV=production \
    PORT=8787 \
    DARKWRITE_DATA_DIR=/data \
    DARKWRITE_WEB_DIR=/app/web \
    DARKWRITE_MIGRATIONS_DIR=/app/drizzle
WORKDIR /app
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/packages/server/dist ./dist
COPY --from=build /repo/packages/frontend/dist ./web
COPY --from=build /repo/packages/app-desktop/drizzle ./drizzle
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/server.js"]
