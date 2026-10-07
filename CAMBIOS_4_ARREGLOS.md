# 4 arreglos — notificaciones, perfil, registro, pagos

## 1. Notificaciones/mensajes: ya no llegan todas al iniciar sesión, y los puntos rojos son reales

**La causa del spam:** el sistema de toasts (`ToastSystem` en `App.tsx`) arrancaba
su contador de "última notificación vista" en `0` cada vez que hacías login.
Como pedía `/notifications/poll?since=0`, el primer sondeo traía **todo el
historial** de notificaciones y las mostraba todas como si fueran nuevas.

**El arreglo:** al iniciar sesión, primero se consulta cuál es el id más alto
que ya existe y el contador arranca ahí. Solo se muestran como toast las
notificaciones con un id mayor a ese (las de verdad nuevas).

**Los puntos rojos:** en `Dashboard.tsx`, los íconos de mensajes 🔔 y 💬
tenían el punto rojo escrito directo en el HTML (`<span className="...bg-red-500...">`),
sin ninguna condición — por eso salían siempre. Ahora:
- Backend: `GET /api/notifications/unread-count` y `GET /api/conversations/unread-count`
  (nuevos endpoints).
- Frontend: `Dashboard.tsx` los consulta cada 10 segundos y el punto rojo solo
  se dibuja si el conteo es mayor a 0.

## 2. Perfil: ahora muestra todo lo del registro, y la cédula queda bloqueada

`Perfil.tsx` ahora incluye tipo/número de documento, sexo y género (con
"Otro" + texto libre), además de nombre/teléfono/empresa que ya tenía.

- El **número de documento** solo se puede escribir **una vez**: si el
  usuario ya tiene uno guardado, el campo se muestra bloqueado (gris,
  de solo lectura). Si no tiene, aparece editable — lo llena, guarda, y
  desde ese momento queda fijo. Esto está reforzado en el backend
  (`auth.controller.js` → `updateMe`), no solo escondido en el frontend:
  aunque alguien mande el campo igual por la API, se ignora si ya había
  un documento guardado.
- Sexo y género sí se pueden cambiar siempre.
- Como tu cuenta de administrador (Gabriel) se creó antes de que el
  registro pidiera cédula, la migración `05_perfil_generos_pagos.sql`
  incluye un `UPDATE` puntual que le pone `1127359431` — revisa que el
  correo en ese archivo sea el tuyo antes de correrlo (ver sección de
  migraciones abajo). Una vez corrido eso, la cédula te va a aparecer
  ya bloqueada en el perfil, tal como pediste.

## 3. Registro: tipos de documento con acentos rotos + género "Otro"

**Los acentos rotos** ("C??dula de ciudadan??a") eran un problema de
conexión a MySQL, no de los datos: el pool de `mysql2` no estaba pidiendo
explícitamente `utf8mb4`, así que en ciertos entornos negociaba un charset
distinto y las tildes/ñ salían como `?`. Se arregló con una sola línea en
`backend/src/config/database.js` (`charset: "utf8mb4"`).

**Género "Otro":** se agregó un valor `OTHER` a la tabla `genders` (vía
migración) y una columna nueva `user_gender_other` en `users` para el texto
libre. Tanto el registro (`RegistroUsuario.tsx`) como el perfil
(`Perfil.tsx`) muestran un campo de texto que aparece solo cuando eliges
"Otro" en el selector de género.

## 4. Pasarela de pago real (Wompi) + envío que se cobra siempre

Se integró **Wompi**, la pasarela más usada en Colombia — cubre PSE con
todos los bancos, tarjetas, Nequi y Bancolombia. El comprador termina el
pago en la página segura de Wompi (no en nuestro servidor), así que los
datos de tarjeta o las claves bancarias nunca pasan por tu backend.

**Lo que necesitas hacer para activarla:**
1. Crea una cuenta gratis en https://comercios.wompi.co (tiene modo sandbox
   para probar sin cobrar dinero real).
2. Copia tus llaves a `backend/.env` (ver `backend/.env.example`, que
   quedó con todas las variables nuevas documentadas):
   ```
   WOMPI_ENV=sandbox
   WOMPI_PUBLIC_KEY=pub_test_...
   WOMPI_PRIVATE_KEY=prv_test_...
   WOMPI_INTEGRITY_SECRET=...
   WOMPI_EVENTS_SECRET=...
   SHIPPING_FLAT_COP=12000
   ```
   Mientras esas variables no estén configuradas, el botón de pago se
   deshabilita solo y el checkout avisa que la pasarela no está lista —
   no se rompe, simplemente no deja pagar.
3. (Opcional, para producción) en el dashboard de Wompi configura la URL
   de webhook apuntando a `https://tu-dominio.com/api/payments/webhook`.
   En desarrollo local no hace falta: la confirmación también ocurre
   apenas el comprador vuelve de la página de Wompi.

**Cómo funciona el flujo:**
- El comprador llena dirección + elige un método (solo para tu marca /
  preferencia; el método real se escoge dentro de la página de Wompi).
- `POST /api/payments/checkout` crea el pedido en tu base de datos
  (tablas nuevas `orders` y `order_items`, en la migración) y devuelve
  una firma de integridad calculada en el servidor (nunca en el navegador,
  para que nadie pueda alterar el monto a cobrar).
- El navegador va a `checkout.wompi.co` (el Web Checkout oficial de
  Wompi) y, al terminar, Wompi lo trae de vuelta a tu app.
- Tu app confirma el pago contra la API de Wompi
  (`POST /api/payments/orders/:id/confirm`) y ahí sí marca el pedido
  como pagado, limpia el carrito y notifica al comprador.

**El envío siempre se cobra**, incluido en pago contraentrega: se agregó
un costo de envío fijo (`SHIPPING_FLAT_COP`, $12.000 COP por defecto,
configurable) que ahora aparece en el carrito y en el checkout. Si el
comprador elige "Pago Contraentrega", el envío se cobra de inmediato por
Wompi (con el método que elija dentro de su página) y el valor de los
productos se paga en efectivo/datáfono al recibir el pedido — el pedido
queda con estado `COD_PENDING` hasta la entrega.

**De paso se corrigió** un bug que existía desde antes: el carrito nunca
guardaba a qué vendedor pertenecía cada producto (`seller` salía siempre
vacío), lo cual ya afectaba la función de "calificar vendedores" al
terminar una compra. Ahora sí viaja el vendedor real.

## Migraciones a correr

Aplica, en este orden, sobre tu base `mgyj_market_db` (las dos primeras ya
las tenías; solo falta la nueva):
```
mysql -u root -p mgyj_market_db < backend/database/01_schema_original.sql   # si no la habías corrido
mysql -u root -p mgyj_market_db < backend/database/02_extend_schema.sql     # si no la habías corrido
mysql -u root -p mgyj_market_db < backend/database/05_perfil_generos_pagos.sql
```
La `05` agrega: género "Otro", la columna de texto libre, las tablas
`orders`/`order_items`, y el `UPDATE` puntual de tu cédula de admin
(revisa el correo en el archivo antes de correrla).

## Archivos nuevos
- Backend: `config/wompi.js`, `models/order.model.js`,
  `controllers/payment.controller.js`, `routes/payment.routes.js`,
  `models/catalog.model.js` (ya existía de la entrega anterior),
  `database/05_perfil_generos_pagos.sql`, `.env.example`.

## Archivos modificados (resumen)
- `config/database.js` (charset utf8mb4), `models/user.model.js` (perfil
  completo + documento bloqueado), `controllers/auth.controller.js`
  (registro con `genderOther`, `updateMe` con sexo/género/documento),
  `models/cart.model.js` (vendedor real por ítem), `models/notification.model.js`
  y `models/conversation.model.js` (+ `countUnread*`), sus controllers y
  routes, `app.js` (rutas de pagos y catálogos).
- Frontend: `App.tsx` (fix del spam de toasts), `Dashboard.tsx` (puntos
  rojos reales), `Perfil.tsx` (reescrito), `RegistroUsuario.tsx` (género
  "Otro"), `Carrito.tsx` y `Checkout.tsx` (envío real + Wompi),
  `UserContext.tsx` (campos nuevos del perfil).
