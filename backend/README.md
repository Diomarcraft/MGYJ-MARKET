# MGYJ Market — Backend (Node.js + Express + MySQL)

API que conecta el frontend de Figma (React/Vite) con tu base de datos
MySQL real `mgyj_market`, siguiendo el patrón MVC de la guía
(Modelo → Controlador → Vista, con `fetch` desde el navegador).

## 1. Instalar

```bash
cd backend
npm install
cp .env.example .env
```

Edita `.env` con los datos de tu MySQL local (usuario, contraseña, nombre
de la base). Puedes ajustar `PORT`, `JWT_SECRET` y `CORS_ORIGIN` (origen
del frontend, por defecto `http://localhost:5173`).

## 2. Crear la base de datos

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS mgyj_market"
mysql -u root -p mgyj_market < database/01_schema_original.sql
mysql -u root -p mgyj_market < database/02_extend_schema.sql
```

- `01_schema_original.sql` es exactamente el script que ya tenías (no se
  modificó nada).
- `02_extend_schema.sql` agrega solo las columnas que el frontend de
  Figma necesita y que el modelo original no tenía: avatar de usuario,
  datos de empresa, imágenes/especificaciones de producto, vistas,
  ubicación y calificación de reseñas. **Ejecútalo siempre después del
  primero.**

## 3. Levantar el servidor

```bash
npm run dev     # con recarga automática (nodemon)
# o
npm start
```

Debe imprimir `✅ Conectado a MySQL` y quedar escuchando en
`http://localhost:4000`. Prueba `http://localhost:4000/api/health`.

## 4. Estructura (MVC, igual que la guía)

```
src/
├── server.js            arranca el servidor
├── app.js                configura Express, CORS y rutas
├── config/database.js     pool de conexiones MySQL
├── models/                 M — SQL puro, sin conocer req/res
├── controllers/             C — validan, llaman al modelo, responden JSON
├── validators/                reglas de validación reutilizables
├── middlewares/                 auth (JWT) y manejo de errores
└── routes/                       une cada URL con su controlador
```

## 5. Autenticación

No se usa Supabase Auth: el login usa la tabla `accesses` de tu propio
esquema (usuario = correo, contraseña con `bcryptjs`) y emite un JWT
propio. El frontend lo guarda y lo manda como
`Authorization: Bearer <token>` en cada petición protegida.

## 6. Notas sobre el mapeo de datos

- Los roles de tu tabla `roles` (BUYER/SELLER/ADMIN) se traducen a
  `comprador/vendedor/admin` y viceversa (`src/utils/roles.js`).
- Los códigos de `categories` (ELEC, ROPA, CALZ...) se traducen a los
  slugs que usan los filtros del frontend (electronica, ropa, hogar...)
  en `src/utils/categories.js`.
- El estado de un producto (`activo/pausado/eliminado`) se calcula a
  partir de `prod_is_active` y `prod_deleted_at`, sin necesidad de una
  columna nueva.
- Los mensajes en tiempo real de Supabase (canales `postgres_changes`)
  se reemplazaron por *polling* corto desde el frontend
  (`GET /api/notifications/poll?since=...` y recarga de mensajes cada
  pocos segundos), que es el equivalente estándar en un stack
  Node/Express clásico sin WebSockets.

## 7. Migración obligatoria (lote 8)

Antes de arrancar esta versión:

```bash
npm run db:migrate   # aplica database/10_sesiones_login_contraentrega.sql (aditiva, repetible)
```

Si falta, el servidor no arranca y lo indica en la consola.

## 7.1 Pruebas

```bash
npm test         # lógica pura (no necesita MySQL)
npm run test:db  # MySQL real: dinero, contraentrega, recuperación por correo, sesiones, login, catálogo
```

`npm run test:db` crea una base temporal `<DB_NAME>_it_<hora>` copiando la
estructura de la tuya, corre ahí (checkout, pago aprobado, billetera,
entrega, retiro, monto alterado, contraentrega anulada, recuperación de
contraseña) y la borra al terminar. Tu base de datos no se toca.

## 8. Producción

1. `NODE_ENV=production`, un `JWT_SECRET` aleatorio y `FRONTEND_URL` con tu dominio.
2. `CORS_ORIGIN` con el dominio del frontend (las URLs de ngrok solo valen en desarrollo).
3. SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`) para los correos de recuperación.
4. `cd figma_frontend && npm run build`: el backend sirve `figma_frontend/dist` en el mismo puerto.
5. Si el hosting pone un proxy delante, `TRUST_PROXY=1` (para que los límites de peticiones vean la IP real).
