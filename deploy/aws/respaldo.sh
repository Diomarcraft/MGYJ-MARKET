#!/usr/bin/env bash
# Copia de seguridad: base de datos + fotos + documentos cifrados.
# La hace la propia app (npm run backup) dentro del volumen /data/backups
# y aquí se saca una copia a /var/backups/mgyj en el servidor.
# La instala instalar.sh para las 3 a. m. todos los días.
#
# IMPORTANTE: también activa las "Automatic snapshots" de Lightsail (copia
# de todo el disco fuera del servidor), o sube /var/backups/mgyj a S3.
set -euo pipefail
DESTINO="${DESTINO:-/srv/mgyj}"
SALIDA=/var/backups/mgyj
cd "$DESTINO/deploy/aws"

docker compose exec -T app node scripts/backup.js
mkdir -p "$SALIDA"
CONT=$(docker compose ps -q app)
docker cp "$CONT:/data/backups/." "$SALIDA/"
# Se conservan las últimas 14 también aquí.
ls -1d "$SALIDA"/20* 2>/dev/null | sort | head -n -14 | xargs -r rm -rf
echo "✅ $(date -u +%F' '%T) copia guardada en $SALIDA"
