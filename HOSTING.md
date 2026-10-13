# Publicar MGYJ MARKET en internet (Railway)

**¿Por qué no GitHub Pages?** GitHub Pages solo sirve páginas estáticas. MGYJ MARKET necesita un servidor Node.js
(pagos, correos, chat en tiempo real) y una base de datos MySQL, así que se usa un hosting de aplicaciones. Esta guía
usa **[Railway](https://railway.com)**: se conecta a tu repositorio de GitHub, crea la base MySQL con un clic y cada vez
que se une algo a `main` publica la nueva versión solo.

- **Costo aproximado:** plan Hobby, USD 5 al mes con USD 5 de consumo incluido. Una tienda que empieza (app + MySQL)
  suele quedar entre USD 5 y 10 al mes. Railway pide una tarjeta.
- **Tiempo:** unos 30 minutos la primera vez.
- El proyecto ya trae todo lo que Railway necesita: `Dockerfile`, `railway.json` y un arranque que crea la base sola la
  primera vez (`backend/scripts/start-prod.js`).

> **¿AWS?** Ver [`AWS.md`](AWS.md) (Lightsail, con instalador).
> Otras opciones que también sirven con este mismo `Dockerfile`: **Render** (necesita una MySQL externa, por ejemplo
> Aiven), **Fly.io**, **DigitalOcean App Platform** + MySQL administrada, o un **VPS** (ver `DEPLOY.md`).

---

## Paso 0 · Unir los cambios a `main`

Railway publica lo que esté en `main`. En GitHub abre el pull request de `mejoras-lanzamiento` hacia `main`, espera a
que las pruebas salgan en verde y pulsa **Merge**.

## Paso 1 · Crear el proyecto

1. Entra a <https://railway.com> → **Login** → **Login with GitHub** y autoriza el acceso al repositorio `MGYJ-MARKET`.
2. **New Project** → **Deploy from GitHub repo** → elige `Diomarcraft/MGYJ-MARKET`.
3. Railway detecta el `Dockerfile` y empieza a construir. El primer intento **va a fallar**: todavía no hay base de
   datos. Es normal.

## Paso 2 · Agregar MySQL

En el proyecto: **+ Create** (o **+ New**) → **Database** → **MySQL**. Se crea un servicio "MySQL" en el mismo proyecto.

## Paso 3 · Disco para fotos y documentos

Sin esto, las fotos de productos se borrarían en cada despliegue.

En el servicio de la app (no en MySQL): clic derecho o **⋮** → **Attach Volume** → *Mount path*: **`/data`**.

## Paso 4 · Dirección web

Servicio de la app → **Settings** → **Networking** → **Generate Domain**. Te da algo como
`mgyj-market-production.up.railway.app`. Cópiala; la usas en el paso 5. (Tu dominio propio se agrega después en
**Custom Domain**.)

## Paso 5 · Variables

Servicio de la app → **Variables** → **Raw Editor**, pega esto y reemplaza lo que está entre `< >`:

```ini
# Base de datos: Railway la completa sola (referencia al servicio MySQL)
MYSQL_URL=${{MySQL.MYSQL_URL}}

NODE_ENV=production
TRUST_PROXY=1
FRONTEND_URL=https://<tu-dominio-de-railway>
CORS_ORIGIN=https://<tu-dominio-de-railway>

# Tu correo: quien se registre con él será el primer administrador
INITIAL_ADMIN_EMAIL=<tu-correo>

# Secretos NUEVOS (ver cómo generarlos abajo). Guárdalos también en un gestor de contraseñas.
JWT_SECRET=<96 caracteres aleatorios>
PAYOUT_ENCRYPTION_KEY=<64 caracteres hex>

# Correo (contraseña de aplicación de Gmail NUEVA)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=mgyjmarket@gmail.com
SMTP_PASSWORD=<contraseña de aplicación>
MAIL_FROM=MGYJ MARKET <mgyjmarket@gmail.com>

# Pagos: empieza en PRUEBAS (sandbox) y cambia a producción cuando todo funcione
WOMPI_ENV=sandbox
WOMPI_PUBLIC_KEY=<pub_test_...>
WOMPI_PRIVATE_KEY=<prv_test_...>
WOMPI_INTEGRITY_SECRET=<test_integrity_...>
WOMPI_EVENTS_SECRET=<test_events_...>
PAYOUT_MODE=manual

# Seguridad
ADMIN_REQUIRE_2FA=true
SELLER_VERIFICATION_REQUIRED=true
SHOW_REAL_ERRORS=false
```

**Generar los secretos** (en tu PC, una terminal en la carpeta `backend`):

```bash
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('PAYOUT_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

Guarda los cambios. Railway vuelve a desplegar solo.

## Paso 6 · Revisar el despliegue

Servicio de la app → **Deployments** → el último → **View Logs**. Debes ver:

```
🆕 La base "railway" está vacía: creando estructura y catálogos…
✅ … aplicado …
🚀 MGYJ Market escuchando …
```

También aparece la "Revisión de producción": lista lo que sigue en modo prueba (por ejemplo Wompi en sandbox). Son
avisos; no impiden arrancar.

## Paso 7 · Tu cuenta de administrador

1. Abre tu dirección `https://…up.railway.app` y **regístrate con el correo de `INITIAL_ADMIN_EMAIL`**.
   Quedas como administrador automáticamente.
2. Ve a **Perfil → Verificación en dos pasos → Activar** (con `ADMIN_REQUIRE_2FA=true` el panel admin la exige).

## Paso 8 · Wompi (avisos de pago)

En el panel de Wompi → **Desarrolladores** → **URL de eventos**: `https://<tu-dominio>/api/payments/webhook`.
Haz una compra de prueba con las tarjetas de prueba de Wompi y revisa que el pedido quede pagado.

## Paso 9 · Pasar a dinero real (cuando todo funcione)

1. Cambia `WOMPI_ENV=production` y las 4 llaves por las `prod_` de tu comercio, y la URL de eventos en el Wompi de producción.
2. Haz una compra real pequeña y revisa todo el flujo.
3. Opcional: `STRICT_PRODUCTION=true` para que la app no arranque si algo quedó en modo prueba.

## Paso 10 · Tu dominio (opcional)

Servicio de la app → **Settings → Networking → Custom Domain** → escribe `mgyjmarket.co` y crea en tu proveedor de
dominio el registro CNAME que Railway te muestra. El HTTPS es automático. Después actualiza `FRONTEND_URL`,
`CORS_ORIGIN` y la URL de eventos de Wompi con el dominio nuevo.

---

## Día a día

- **Actualizar la tienda:** une un pull request a `main` → Railway construye y publica solo. Las migraciones nuevas se
  aplican al arrancar.
- **Ver errores:** **View Logs** del servicio (y Sentry si configuras `SENTRY_DSN`).
- **Copias de seguridad:** en el servicio MySQL → **Backups** (según tu plan), y además una copia propia de vez en
  cuando desde tu PC con la URL pública de MySQL (servicio MySQL → **Variables → `MYSQL_PUBLIC_URL`**):

  ```bash
  cd backend
  MYSQL_URL="<MYSQL_PUBLIC_URL>" DB_HOST= DB_USER= DB_PASSWORD= DB_NAME= npm run backup
  ```

  (Las fotos viven en el volumen `/data`. Railway no las copia en sus respaldos de la base de datos.)

## Si algo sale mal

| Síntoma | Qué revisar |
|---|---|
| Logs: `Esperando a MySQL…` muchas veces | Que exista el servicio MySQL y que `MYSQL_URL=${{MySQL.MYSQL_URL}}` esté bien escrito (el nombre debe coincidir con el del servicio). |
| Logs: `Falta JWT_SECRET` | Falta la variable o tiene espacios. |
| La página abre pero las fotos desaparecen tras desplegar | Falta el volumen en `/data` (paso 3). |
| Los pagos se quedan en "pendiente" | La URL de eventos de Wompi (paso 8) y `WOMPI_EVENTS_SECRET`. |
| No llegan correos | `SMTP_*`. Con Gmail se necesita una contraseña de aplicación, no la normal. |
