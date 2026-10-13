# ============================================================
# MGYJ MARKET — imagen para el hosting (Railway, Render, Fly.io, VPS…).
# Compila el frontend y lo sirve el mismo servidor Node (un solo puerto).
# ============================================================

# 1) Compilar el frontend (React + Vite)
FROM node:22-slim AS frontend
WORKDIR /app/figma_frontend
COPY figma_frontend/package.json figma_frontend/package-lock.json ./
RUN npm ci
COPY figma_frontend/ ./
# Opcionales, se leen al compilar (en Railway: variables del servicio).
ARG VITE_SENTRY_DSN=""
ARG VITE_PLAUSIBLE_DOMAIN=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN VITE_PLAUSIBLE_DOMAIN=$VITE_PLAUSIBLE_DOMAIN
RUN npm run build

# 2) Servidor (solo dependencias de producción)
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/ ./
COPY --from=frontend /app/figma_frontend/dist /app/figma_frontend/dist
# Archivos de usuarios: monta un VOLUMEN en /data para que no se pierdan
# al volver a desplegar (fotos, documentos cifrados, copias).
ENV UPLOADS_DIR=/data/uploads PRIVATE_UPLOADS_DIR=/data/private BACKUP_DIR=/data/backups
EXPOSE 4000
CMD ["node", "scripts/start-prod.js"]
