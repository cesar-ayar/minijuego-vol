# syntax=docker/dockerfile:1.7
# ==============================================================================
# Dockerfile multi-etapa endurecido para Plan Navidad-III-E
# - Compila la SPA Vite + Phaser 4 y sirve el backend Node.js 24 LTS nativo
# - Ejecuta como usuario sin privilegios (UID/GID 10001) y código inmutable
# - Elimina gestores de paquetes (npm, npx, yarn, corepack) en tiempo de ejecución
# ==============================================================================

# ------------------------------------------------------------------------------
# Etapa 1: Instalación completa de dependencias para compilación y tipado
# ------------------------------------------------------------------------------
FROM node:24-alpine AS deps

SHELL ["/bin/ash", "-eo", "pipefail", "-c"]
WORKDIR /app

# Copia únicamente los manifiestos para maximizar el aprovechamiento de caché
COPY package.json package-lock.json* ./

RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi \
    && npm cache clean --force

# ------------------------------------------------------------------------------
# Etapa 2: Verificación de tipos y compilación de producción (Vite -> dist/)
# ------------------------------------------------------------------------------
FROM node:24-alpine AS builder

SHELL ["/bin/ash", "-eo", "pipefail", "-c"]
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY server ./server

# Valida TypeScript (cliente + servidor) y genera el bundle optimizado en dist/
RUN npm run typecheck && npm run build

# ------------------------------------------------------------------------------
# Etapa 3: Dependencias exclusivas de producción (sin devDependencies ni scripts)
# ------------------------------------------------------------------------------
FROM node:24-alpine AS prod-deps

SHELL ["/bin/ash", "-eo", "pipefail", "-c"]
WORKDIR /app

COPY package.json package-lock.json* ./

# --ignore-scripts mitiga ataques de cadena de suministro durante la instalación
RUN if [ -f package-lock.json ]; then \
      npm ci --omit=dev --ignore-scripts --no-audit --no-fund; \
    else \
      npm install --omit=dev --ignore-scripts --no-audit --no-fund; \
    fi \
    && npm cache clean --force

# ------------------------------------------------------------------------------
# Etapa 4: Imagen final endurecida de ejecución
# ------------------------------------------------------------------------------
FROM node:24-alpine AS runner

SHELL ["/bin/ash", "-eo", "pipefail", "-c"]
WORKDIR /app

# Metadatos OCI estándar (complementados por docker/metadata-action en CI)
LABEL org.opencontainers.image.title="Plan Navidad-III-E" \
      org.opencontainers.image.description="Experiencia web interactiva en Phaser 4 + servidor backend Node.js endurecido" \
      org.opencontainers.image.vendor="Plan Navidad-III-E" \
      org.opencontainers.image.licenses="UNLICENSED"

# Actualiza paquetes base de Alpine, elimina gestores de paquetes en runtime
# y crea un usuario dedicado sin shell ni privilegios (UID/GID 10001)
RUN apk upgrade --no-cache \
    && rm -rf \
      /usr/local/lib/node_modules/npm \
      /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm \
      /usr/local/bin/npx \
      /usr/local/bin/corepack \
      /opt/yarn* \
      /usr/local/bin/yarn \
      /usr/local/bin/yarnpkg \
      /tmp/* \
      /var/cache/apk/* \
    && addgroup -S -g 10001 appgroup \
    && adduser -S -u 10001 -G appgroup -H -s /sbin/nologin appuser \
    && mkdir -p /app/data \
    && chown 10001:10001 /app/data \
    && chmod 0750 /app/data

# Copia únicamente los artefactos mínimos de ejecución con propiedad root:appgroup
COPY --from=prod-deps --chown=root:appgroup /app/node_modules ./node_modules
COPY --from=builder --chown=root:appgroup /app/dist ./dist
COPY --chown=root:appgroup package.json ./
COPY --chown=root:appgroup server ./server
COPY --chown=root:appgroup src/rules ./src/rules

# Bloquea escritura sobre el código y dependencias (solo /app/data permanece escribible)
RUN chmod -R a-w /app/dist /app/server /app/src /app/node_modules /app/package.json

# Configuración segura por defecto del servidor HTTP del kiosco
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    SERVE_STATIC=true \
    STATIC_DIR=/app/dist \
    RANKING_FILE_PATH=/app/data/ranking.json

# Punto de montaje sugerido para persistir data/ranking.json fuera del contenedor
VOLUME ["/app/data"]

# Ejecuta siempre con UID/GID numérico para compatibilidad con runAsNonRoot
USER 10001:10001

EXPOSE 3001

# Verificación de salud nativa con Node sin requerir curl ni wget en la imagen
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# Forma exec para propagar SIGTERM/SIGINT directamente al apagado limpio de Node
ENTRYPOINT ["node"]
CMD ["server/index.ts"]
