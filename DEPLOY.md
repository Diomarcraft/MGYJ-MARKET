# Salida a producción — MGYJ MARKET

Guía paso a paso para publicar la tienda con clientes y dinero reales en un **VPS propio**.
¿Prefieres algo más simple, sin administrar un servidor? Usa **Railway**: ver [`HOSTING.md`](HOSTING.md).
Marca cada casilla cuando la completes. Lo que **solo tú puedes hacer**
(cuentas, contratos, firmas) está marcado con 👤.

---

## 0. Antes de empezar (👤 tareas del dueño)

- [ ] 👤 **Cambia la contraseña de aplicación de Gmail.** Las que se pegaron en el chat deben considerarse expuestas: en
      <https://myaccount.google.com/apppasswords> borra la actual, crea una nueva y ponla en `SMTP_PASSWORD` del `.env`
      del servidor (nunca en git). Para volumen alto conviene un proveedor transaccional (Brevo, Mailgun, Amazon SES):
      solo cambian `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`.
- [ ] 👤 **Datos del negocio**: completa todos los campos `[Completar…]` en
      `figma_frontend/src/app/legal/negocio.ts` (razón social, NIT, dirección, teléfono, horario). Mientras falten, las
      páginas legales muestran un aviso.
- [ ] 👤 **Revisión legal**: que un abogado revise Términos, Privacidad (Ley 1581 de 2012), Reembolsos/retracto
      (Ley 1480 de 2011) y Cookies. Registra la base de datos en el RNBD de la SIC si te aplica.
- [ ] 👤 **Contador / DIAN**: consulta si debes emitir **factura electrónica** por la comisión de la plataforma (y
      cómo facturan los vendedores). Se hace con un proveedor tecnológico autorizado por la DIAN (Siigo, Alegra,
      Facture, etc.); cuando sepas cuál, se puede integrar su API al confirmar cada venta.
- [ ] 👤 **Dominio** (p. ej. `mgyjmarket.co`) y **servidor** (VPS con Ubuntu 22.04+ de 2 GB RAM o más: DigitalOcean,
      Hetzner, AWS Lightsail, Contabo…).
- [ ] 👤 **Wompi producción**: activa tu comercio en Wompi (documentos de la empresa/persona y cuenta bancaria). Te dan
      las llaves `pub_prod_…`, `prv_prod_…`, el secreto de integridad y el de eventos.

---

## 1. Preparar el servidor (Ubuntu)

```bash
# Node 20+ y herramientas
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git mysql-server
sudo npm install -g pm2

# MySQL: contraseña de root y limpieza básica
sudo mysql_secure_installation
```

### Base de datos y usuario propio (no uses root)

```bash
# Recomendado: empezar LIMPIO (sin los usuarios, productos y pedidos de prueba).
# Opción A — desde tu PC (copia la estructura de tu base de desarrollo):
#   cd backend && npm run db:init-produccion -- mgyj_market_db tu-correo@dominio.co "Tu Nombre"
#   (crea la base, los catálogos y tu usuario admin con una contraseña temporal)
#   y luego la llevas al servidor con npm run backup / backup:restore.
# Opción B — en el servidor, desde el esquema de referencia del repositorio:
sudo mysql -e "CREATE DATABASE mgyj_market_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
sudo mysql mgyj_market_db < backend/database/esquema_actual.sql
#   (después crea tu cuenta en la web y conviértela en admin desde MySQL:
#    UPDATE users_roles SET role_id = (SELECT role_id FROM roles WHERE role_code='ADMIN') WHERE user_id = <tu id>;)

# Usuario de la app: edita la contraseña dentro del archivo antes de correrlo
sudo mysql < backend/database/usuario_produccion.sql
```

---

## 2. Instalar la app

```bash
git clone https://github.com/Diomarcraft/MGYJ-MARKET.git /srv/mgyj
cd /srv/mgyj/backend && npm ci --omit=dev
cd /srv/mgyj/figma_frontend && npm ci && npm run build
```

### `backend/.env` de producción

Copia `backend/.env.example` y ajusta (mínimo):

```ini
NODE_ENV=production
PORT=4000
TRUST_PROXY=1
STRICT_PRODUCTION=true          # no arranca si algo sigue en modo prueba

DB_HOST=localhost
DB_USER=mgyj_app
DB_PASSWORD=<la del paso 1>
DB_NAME=mgyj_market_db

JWT_SECRET=<64+ caracteres aleatorios, NUEVO (no el de desarrollo)>
PAYOUT_ENCRYPTION_KEY=<el MISMO de desarrollo si migras datos; si no, uno nuevo>

FRONTEND_URL=https://mgyjmarket.co
CORS_ORIGIN=https://mgyjmarket.co

WOMPI_ENV=production
WOMPI_PUBLIC_KEY=pub_prod_...
WOMPI_PRIVATE_KEY=prv_prod_...
WOMPI_INTEGRITY_SECRET=prod_integrity_...
WOMPI_EVENTS_SECRET=prod_events_...

PAYOUT_MODE=manual              # ver sección 4
ADMIN_REQUIRE_2FA=true
SHOW_REAL_ERRORS=false

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=mgyjmarket@gmail.com
SMTP_PASSWORD=<contraseña de aplicación NUEVA>
MAIL_FROM="MGYJ MARKET <mgyjmarket@gmail.com>"

BACKUP_DIR=/var/backups/mgyj
BACKUP_KEEP=14
```

Generar secretos: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

> ⚠️ `PAYOUT_ENCRYPTION_KEY` cifra las cuentas bancarias y los secretos de 2FA. Si la cambias, lo cifrado con la
> anterior ya no se puede leer. Guárdala también en un gestor de contraseñas.

```bash
cd /srv/mgyj/backend
npm run db:migrate              # aplica las migraciones 10 a 15 (no borra nada)
pm2 start src/server.js --name mgyj
pm2 save && pm2 startup         # que arranque sola al reiniciar el servidor
pm2 logs mgyj                   # revisa la "Revisión de producción" al arrancar
```

Al arrancar con `NODE_ENV=production` la consola lista lo que sigue en modo prueba (Wompi sandbox, retiros
simulados, usuario root, falta de https…). Con `STRICT_PRODUCTION=true` no arranca hasta corregirlo.

---

## 3. HTTPS (obligatorio)

La opción más simple es **Caddy**: saca y renueva el certificado solo.

```bash
sudo apt install -y caddy
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
mgyjmarket.co, www.mgyjmarket.co {
    @comprimible not path /api/realtime/stream
    encode @comprimible zstd gzip
    reverse_proxy localhost:4000 {
        flush_interval -1          # tiempo real (SSE) sin demoras
    }
}
EOF
sudo systemctl reload caddy
```

<details><summary>Alternativa con Nginx + Certbot</summary>

```nginx
server {
    server_name mgyjmarket.co www.mgyjmarket.co;
    client_max_body_size 20m;              # fotos de productos
    location /api/realtime/stream {        # tiempo real (SSE)
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_read_timeout 1h;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

`sudo certbot --nginx -d mgyjmarket.co -d www.mgyjmarket.co`
</details>

Firewall: solo 22, 80 y 443 abiertos (`sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable`).
MySQL (3306) **no** debe quedar expuesto a internet.

---

## 4. Dinero real

### Cobros (Wompi)
1. `WOMPI_ENV=production` y las 4 llaves de producción (sección 2).
2. En el dashboard de Wompi → Desarrolladores → **URL de eventos**: `https://mgyjmarket.co/api/payments/webhook`
3. Haz **una compra real pequeña** (p. ej. un producto de $1.000) y verifica: llega el correo, la orden queda pagada,
   la billetera del vendedor sube, el panel admin la muestra.

### Retiros de los vendedores (`PAYOUT_MODE`)
| Modo | Qué pasa | Cuándo usarlo |
|---|---|---|
| `simulated` | No se mueve dinero (solo pruebas) | **Nunca en producción** |
| `manual` | El vendedor pide el retiro; tú transfieres desde tu banco y lo marcas como pagado en el panel admin | **Recomendado al empezar** |
| `wompi` | Wompi "Pagos a terceros" transfiere solo | Cuando Wompi te active ese producto (requiere `WOMPI_PAYOUTS_*` y URL de eventos `https://mgyjmarket.co/api/wallet/payouts/webhook`) |

---

## 5. Copias de seguridad

`npm run backup` guarda la base (comprimida) + las imágenes en `BACKUP_DIR/AAAA-MM-DD_HHMMSS/` y conserva las
últimas `BACKUP_KEEP`. Restaurar: `npm run backup:restore -- <carpeta> <base_destino>`.

Programarla todos los días a las 3 a. m. (Linux):

```bash
crontab -e
0 3 * * * cd /srv/mgyj/backend && /usr/bin/npm run backup >> /var/log/mgyj-backup.log 2>&1
```

**Una copia en el mismo servidor no basta**: súbela a otro lugar. Con `rclone` (Google Drive, S3, Dropbox…):

```bash
30 3 * * * rclone sync /var/backups/mgyj remoto:mgyj-backups
```

En Windows (si el servidor fuera Windows): Programador de tareas → Acción `npm` con argumentos `run backup` e
"Iniciar en" la carpeta `backend`.

👤 **Prueba una restauración** al menos una vez al mes en una base aparte: una copia que nunca se probó no es una copia.

---

## 6. Seguridad de las cuentas

- Cada administrador: Perfil → **Verificación en dos pasos** → Activar (Google Authenticator / Microsoft
  Authenticator). Guarda los 8 códigos de respaldo. Con `ADMIN_REQUIRE_2FA=true` el panel admin no abre sin ella.
- Cuentas de GitHub del equipo con 2FA activado.
- Nunca subas `.env` ni la carpeta `backups/` a git (ya están en `.gitignore`).

---

## 6b. Monitoreo de errores (Sentry)

1. 👤 Crea una cuenta gratis en <https://sentry.io> y dos proyectos: "Node.js" (servidor) y "React" (navegador).
2. En `backend/.env`: `SENTRY_DSN=<DSN del proyecto Node>`.
3. En `figma_frontend/.env.production`: `VITE_SENTRY_DSN=<DSN del proyecto React>` y vuelve a compilar (`npm run build`).
4. Sentry te envía un correo cuando algo falla. No recibe contraseñas, tokens, direcciones ni cuerpos de las peticiones.

## 6c. Estadísticas de visitas (opcional, Plausible)

Cuenta en <https://plausible.io> (de pago, sin cookies). Pon `VITE_PLAUSIBLE_DOMAIN=tu-dominio` (frontend, recompilar) y
`PLAUSIBLE_DOMAIN=tu-dominio` (backend). El aviso y la política de cookies se actualizan solos y se vuelve a preguntar a
todos; solo se cuentan las visitas de quien pulse "Aceptar".

## 6d. Operación diaria del administrador

- **Verificaciones** (panel admin → Verificaciones): aprueba o rechaza la identidad de cada vendedor antes de su primer retiro.
- **Devoluciones** (panel admin → Devoluciones): pedidos que el comprador canceló antes del envío. La venta ya se anuló sola;
  devuelve el dinero (Wompi → Transacciones → la transacción, o transferencia) y anota el comprobante.
- **Retiros** (con `PAYOUT_MODE=manual`): transfiere y márcalos como pagados.
- **Cupones** (panel admin → Cupones): el descuento lo asume la plataforma, no el vendedor.

## 6e. Avisos por WhatsApp (opcional)

1. 👤 En <https://developers.facebook.com> crea una app de tipo **Business** y agrega el producto **WhatsApp**.
2. Registra el número de la tienda (no puede estar usándose en la app normal de WhatsApp) y verifica tu negocio en Meta.
3. En **WhatsApp → Message templates** crea una plantilla de categoría *Utility*, idioma *Spanish (COL)*, nombre
   `aviso_mgyj` y cuerpo `MGYJ MARKET: {{1}}`. Espera a que Meta la apruebe.
4. En `backend/.env`: `WHATSAPP_TOKEN` (token permanente de un usuario del sistema), `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_TEMPLATE=aviso_mgyj`, `WHATSAPP_TEMPLATE_LANG=es_CO`. Reinicia.
5. En el perfil aparecerá "Avisos por WhatsApp". Solo reciben quienes lo activen. Meta cobra por conversación
   (revisa sus tarifas para Colombia).

## 7. Buscadores (SEO)

- `https://mgyjmarket.co/robots.txt` y `https://mgyjmarket.co/sitemap.xml` se generan solos (usan `FRONTEND_URL`).
- 👤 Registra el dominio en **Google Search Console** y envía el sitemap.
- Cada producto tiene su URL (`/producto/123`) con título, descripción e imagen para WhatsApp/Facebook.

---

## 8. Actualizar la tienda después

```bash
cd /srv/mgyj && git pull
cd backend && npm ci --omit=dev && npm run backup && npm run db:migrate
cd ../figma_frontend && npm ci && npm run build
pm2 restart mgyj
```

(Siempre `npm run backup` **antes** de migrar.)

---

## 9. Comandos útiles

| Comando (en `backend/`) | Para qué |
|---|---|
| `npm run db:migrate` | Aplica migraciones nuevas (seguras de repetir) |
| `npm run db:schema-snapshot` | Regenera `database/esquema_actual.sql` después de una migración (súbelo a git) |
| `npm run db:init-produccion` | Crea una base limpia con catálogos y un admin |
| `npm run backup` / `npm run backup:restore` | Copias de seguridad |
| `npm run images:optimize` | Comprime las fotos ya subidas (las nuevas se comprimen solas) |
| `npm test` / `npm run test:db` | Pruebas automáticas |
| `pm2 logs mgyj` / `pm2 restart mgyj` | Ver registros / reiniciar |
