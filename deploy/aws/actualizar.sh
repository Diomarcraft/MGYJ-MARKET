#!/usr/bin/env bash
# Publica la última versión de main (o aplica cambios del .env):
#   cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh
# Hace una copia de seguridad antes de actualizar. Las migraciones nuevas
# se aplican solas al arrancar (no borran datos).
set -euo pipefail
DESTINO="${DESTINO:-/srv/mgyj}"
RAMA="${RAMA:-main}"

bash "$DESTINO/deploy/aws/respaldo.sh" || echo "⚠️  La copia previa falló; se continúa."
git -C "$DESTINO" pull --ff-only origin "$RAMA"
cd "$DESTINO/deploy/aws"
docker compose up -d --build
docker image prune -f >/dev/null
echo "✅ Actualizado. Revisa:  sudo docker compose logs --tail 50 app"
