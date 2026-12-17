# ---------- Compilación ----------
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci
COPY tsconfig.json tsconfig.build.json VERSION ./
COPY src src
COPY web web
RUN npx tsc -p tsconfig.build.json && cd web && npm run build

# ---------- Imagen final ----------
FROM node:22-slim
ARG APP_VERSION=dev
ENV NODE_ENV=production \
    NODE_NO_WARNINGS=1 \
    DATA_DIR=/data \
    PORT=8080 \
    TZ=Europe/Madrid \
    APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist
COPY VERSION ./
# usuario sin privilegios (uid 1000, el mismo que el usuario umbrel)
RUN mkdir -p /data && chown -R 1000:1000 /data
USER 1000
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=60s --timeout=5s --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server/main.js"]
