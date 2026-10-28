#!/usr/bin/env bash
# ============================================================
# Instalador de MGYJ MARKET en un servidor Ubuntu nuevo
# (AWS Lightsail o EC2). Ver AWS.md en la raíz del repositorio.
#
# Como el repositorio es privado, en el servidor (terminal del navegador
# de Lightsail) crea el archivo y pega su contenido:
#   nano instalar.sh      (pegar, Ctrl+O, Enter, Ctrl+X)
#   sudo bash instalar.sh
#
# Se puede volver a ejecutar: no borra datos ni cambia secretos ya creados.
# ============================================================
set -euo pipefail

REPO_SSH="${REPO_SSH:-git@github.com:Diomarcraft/MGYJ-MARKET.git}"
RAMA="${RAMA:-main}"
DESTINO="${DESTINO:-/srv/mgyj}"
ENV_FILE="$DESTINO/deploy/aws/.env"

if [ "$(id -u)" -ne 0 ]; then
  echo "Ejecútalo con sudo:  sudo bash instalar.sh"; exit 1
fi

paso() { echo; echo "=== $* ==="; }

# ── 1. Paquetes y Docker ─────────────────────────────────────
paso "1/7 Instalando Docker y herramientas"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl openssl ca-certificates
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

# ── 2. Memoria de intercambio (servidores de 1-2 GB) ──────────
paso "2/7 Memoria de intercambio"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Swap de 2 GB activada."
else
  echo "Ya había swap."
fi

# ── 3. Acceso de solo lectura al repositorio privado ──────────
paso "3/7 Acceso al repositorio de GitHub"
mkdir -p /root/.ssh && chmod 700 /root/.ssh
LLAVE=/root/.ssh/mgyj_deploy
if [ ! -f "$LLAVE" ]; then
  ssh-keygen -t ed25519 -N "" -C "mgyj-servidor" -f "$LLAVE" >/dev/null
fi
cat > /root/.ssh/config <<CFG
Host github.com
  IdentityFile $LLAVE
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
CFG
if ! git ls-remote "$REPO_SSH" >/dev/null 2>&1; then
  echo
  echo "Copia esta llave y agrégala en GitHub:"
  echo "  Repositorio → Settings → Deploy keys → Add deploy key"
  echo "  Título: servidor-aws   (NO marques 'Allow write access')"
  echo
  cat "$LLAVE.pub"
  echo
  read -r -p "Cuando la hayas agregado, presiona Enter… " _
  until git ls-remote "$REPO_SSH" >/dev/null 2>&1; do
    read -r -p "GitHub todavía no acepta la llave. Revisa y presiona Enter para reintentar… " _
  done
fi

# ── 4. Código ────────────────────────────────────────────────
paso "4/7 Descargando la tienda ($RAMA)"
if [ -d "$DESTINO/.git" ]; then
  git -C "$DESTINO" fetch --quiet origin "$RAMA"
  git -C "$DESTINO" checkout --quiet "$RAMA"
  git -C "$DESTINO" pull --quiet --ff-only origin "$RAMA"
else
  git clone --quiet --branch "$RAMA" "$REPO_SSH" "$DESTINO"
fi

# ── 5. Configuración (.env) ───────────────────────────────────
paso "5/7 Configuración"
if [ ! -f "$ENV_FILE" ]; then
  IP=$(curl -fsS https://checkip.amazonaws.com || curl -fsS https://ifconfig.me || echo "")
  IP=$(echo "$IP" | tr -d '[:space:]')
  SUGERIDO=""
  [ -n "$IP" ] && SUGERIDO="$(echo "$IP" | tr '.' '-').sslip.io"
  echo "Dominio de la tienda. Si aún no tienes uno, deja el sugerido (funciona con HTTPS)."
  read -r -p "Dominio [$SUGERIDO]: " DOMINIO
  DOMINIO="${DOMINIO:-$SUGERIDO}"
  read -r -p "Tu correo (serás el primer administrador): " ADMIN
  read -r -p "Correo de Gmail que envía los avisos [mgyjmarket@gmail.com]: " SMTP_USER
  SMTP_USER="${SMTP_USER:-mgyjmarket@gmail.com}"
  read -r -s -p "Contraseña de aplicación de ese Gmail (Enter para configurarla después): " SMTP_PASS; echo
  SMTP_PASS=$(echo "$SMTP_PASS" | tr -d '[:space:]')   # Gmail la muestra con espacios

  umask 077
  cat > "$ENV_FILE" <<ENV
# Generado por instalar.sh el $(date -u +%Y-%m-%d). NO lo subas a git.
# Después de cambiar algo:  cd $DESTINO && sudo bash deploy/aws/actualizar.sh
DOMINIO=$DOMINIO
INITIAL_ADMIN_EMAIL=$ADMIN

# Base de datos (contraseñas aleatorias generadas aquí)
DB_PASSWORD=$(openssl rand -hex 24)
DB_ROOT_PASSWORD=$(openssl rand -hex 24)

# Secretos de la app (guárdalos también en un gestor de contraseñas)
JWT_SECRET=$(openssl rand -hex 48)
PAYOUT_ENCRYPTION_KEY=$(openssl rand -hex 32)

# Correo
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=$SMTP_USER
SMTP_PASSWORD=$SMTP_PASS
MAIL_FROM=MGYJ MARKET <$SMTP_USER>

# Pagos: empieza en sandbox; pon tus llaves de Wompi y cambia a production cuando todo funcione
WOMPI_ENV=sandbox
WOMPI_PUBLIC_KEY=
WOMPI_PRIVATE_KEY=
WOMPI_INTEGRITY_SECRET=
WOMPI_EVENTS_SECRET=
PAYOUT_MODE=manual

# Envíos con tarifas reales de transportadoras (Envia.com). Sin llave rige la tarifa fija.
ENVIA_API_KEY=
ENVIA_ENV=sandbox

# Seguridad
ADMIN_REQUIRE_2FA=true
SELLER_VERIFICATION_REQUIRED=true
SHOW_REAL_ERRORS=false
BACKUP_KEEP=14

# Opcionales
# SENTRY_DSN=
# VITE_SENTRY_DSN=
# PLAUSIBLE_DOMAIN=
# VITE_PLAUSIBLE_DOMAIN=
ENV
  echo "Configuración guardada en $ENV_FILE"
else
  echo "Ya existe $ENV_FILE: se conserva."
fi

# ── 6. Arranque ──────────────────────────────────────────────
paso "6/7 Construyendo y arrancando (la primera vez tarda varios minutos)"
cd "$DESTINO/deploy/aws"
docker compose up -d --build
docker image prune -f >/dev/null

# ── 7. Copias de seguridad diarias (3 a. m.) ──────────────────
paso "7/7 Copias de seguridad diarias"
cat > /etc/cron.d/mgyj-respaldo <<CRON
0 3 * * * root bash $DESTINO/deploy/aws/respaldo.sh >> /var/log/mgyj-respaldo.log 2>&1
CRON
chmod 644 /etc/cron.d/mgyj-respaldo

DOMINIO=$(grep '^DOMINIO=' "$ENV_FILE" | cut -d= -f2)
echo
echo "============================================================"
echo " Listo. En 1-2 minutos abre:  https://$DOMINIO"
echo " Regístrate con el correo de INITIAL_ADMIN_EMAIL: serás admin."
echo " Ver lo que pasa:   cd $DESTINO/deploy/aws && sudo docker compose logs -f app"
echo " Editar ajustes:    sudo nano $ENV_FILE   (y luego actualizar.sh)"
echo "============================================================"
