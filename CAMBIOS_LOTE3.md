# Lote 3 — arreglos + billetera de vendedores

## Bugs corregidos

**1. Imagen "bugueada" en el checkout.** Cuando un producto no tiene foto
(como tus productos de prueba), el navegador mostraba el ícono roto típico
de imagen-no-encontrada. Ahora, si no hay imagen, se muestra un ícono de
caja en su lugar — en el checkout y en el carrito.

**2 y 3. Alineación del chat.** Esto en realidad **no era un error**: cada
persona ve sus propios mensajes en azul a la derecha y los del otro en
blanco a la izquierda — así funciona cualquier chat (WhatsApp, Messenger,
etc.). En tu prueba, todos los mensajes los mandó una sola persona (nadie
contestó), así que quien los mandó los vio todos a la derecha, y quien los
recibió los vio todos a la izquierda — eso es correcto. No toqué `Mensajes.tsx`.

**4. "No tienes permisos" en el panel de administrador.** Encontré la causa
real: la base de datos permite que un usuario tenga más de un rol a la vez,
y el código elegía el que se había creado **primero** — si tu cuenta tuvo
primero el rol de comprador (al registrarte) y el de administrador se
agregó después, el sistema seguía viéndote como comprador. Ahora el código
le da prioridad a `admin` sobre cualquier otro rol, sin importar el orden
en que se hayan asignado (`models/user.model.js`).

**5. Métodos de pago duplicados.** Quité la grilla de 7 botones (PSE,
Nequi, Daviplata, Tarjeta, Efecty, Baloto...) del checkout — Wompi ya
muestra esas opciones dentro de su propia página, así que mostrarlas
también en la nuestra era redundante y confuso. Ahora solo hay una
elección real (la única que de verdad cambia lo que se cobra):
**"Pagar todo en línea"** vs **"Pago contraentrega"**. El backend guarda,
después de cada pago, el método real que Wompi reportó (PSE, tarjeta,
Nequi, etc.) en vez de que nosotros lo adivináramos.

**Además (encontrado al revisar el checkout):** el archivo que subiste
tenía dos problemas nuevos que rompían el pago por completo:
- Faltaba la línea que guarda el pedido pendiente antes de ir a Wompi
  (sin eso, nunca se puede confirmar el pago al volver).
- El `redirect-url` estaba escrito a mano como `"https://ngrok-free.dev"`
  (el dominio genérico de ngrok, no tu túnel real). Lo devolví a
  `window.location.origin` — así toma automáticamente la URL con la que
  se abrió la app, sea tu ngrok de hoy, el de mañana, o tu dominio real
  cuando publiques el sitio.
- Le agregué también `allowedHosts` en `vite.config.ts` (si no, Vite
  bloquea las conexiones que llegan por ngrok) y el backend ahora acepta
  automáticamente cualquier subdominio `*.ngrok-free.app/.dev` sin que
  tengas que tocar `CORS_ORIGIN` cada vez que ngrok te da una URL nueva.

## Funciones nuevas

**1. Aviso al vendedor cuando le compran.** Cuando un pago queda aprobado
(o, en contraentrega, cuando se paga el envío), cada vendedor involucrado
recibe una notificación: "Fulano compró 2 × Producto. Pedido #123." Si el
pedido tiene productos de varios vendedores, cada uno recibe su propio
aviso.

**2. Notificaciones que no se repiten.** Ya sonaban una sola vez por
notificación nueva (esto ya lo habíamos resuelto en el lote anterior).
Ahora además, al abrir la pantalla de Notificaciones, todas se marcan
como leídas automáticamente — así el punto rojo de la campana no se queda
pegado después de haberlas visto.

**3. Billetera de vendedores.** Nueva sección "Mi Billetera" (ícono de
billetera junto a Estadísticas, visible solo para vendedores y admin):
- Muestra el saldo disponible para retirar, con la comisión del 5% ya
  calculada.
- Formulario para guardar cuenta bancaria (banco, tipo de cuenta, número)
  o billetera digital (Nequi/Daviplata + celular), con nombre y documento
  del titular.
- Botón "Retirar", bloqueado si no hay saldo, si no hay cuenta guardada,
  o si no han pasado los 3 días desde el último retiro (el mensaje te
  dice la fecha exacta en que se habilita de nuevo).
- Historial de retiros con su estado.

**Importante — qué SÍ y qué NO hace esta primera versión de la billetera:**
- El saldo disponible solo cuenta lo que un comprador pagó 100% en línea
  por Wompi (pedidos con estado `PAID`). En un pedido contraentrega, el
  valor de los productos lo cobra quien entrega, no la plataforma — así
  que la plataforma no tiene ese dinero para poder girárselo al vendedor
  por ese pedido.
- Cuando el vendedor pide un retiro, queda registrado con estado
  "En proceso" (`PENDING`). **La transferencia real del dinero todavía no
  está automatizada** — eso requeriría integrar la API de "Pagos a
  Terceros" de Wompi (la vi habilitada en tu cuenta, en la captura que
  mandaste) para que el giro bancario salga solo. Por ahora, como admin,
  tendrías que ver esas solicitudes en la base de datos (tabla
  `withdrawals`) y marcarlas como `PAID` manualmente una vez hagas la
  transferencia por fuera (banco, Nequi, etc.). Si quieres, en otra
  sesión conectamos esa parte a la API de Wompi para que también salga
  automático — es una integración bastante grande por sí sola y preferí
  no mezclarla apurada con todo lo demás de este mensaje.

## Migración pendiente

Antes de reiniciar el backend, corre esta migración nueva (agrega las
tablas de la billetera):
```
mysql -u root -p mgyj_market_db < backend/database/06_billetera_vendedores.sql
```

## Archivos nuevos
- Backend: `models/wallet.model.js`, `controllers/wallet.controller.js`,
  `routes/wallet.routes.js`, `database/06_billetera_vendedores.sql`.
- Frontend: `components/MiBilletera.tsx`.

## Archivos modificados
- `Checkout.tsx` (imagen con respaldo, métodos de pago simplificados,
  arreglo del redirect-url y del pedido pendiente que faltaba),
  `Carrito.tsx` (imagen con respaldo), `Dashboard.tsx` (botón de
  billetera), `App.tsx` (ruta "billetera"), `Notificaciones.tsx`
  (marcar todas como leídas al abrir), `vite.config.ts` (permitir
  acceso por ngrok).
- Backend: `models/user.model.js` (prioridad de rol admin),
  `controllers/payment.controller.js` (notificar vendedores + guardar
  método real de pago), `models/order.model.js` (consulta de líneas de
  pedido por vendedor), `app.js` (rutas de billetera + CORS con ngrok).
