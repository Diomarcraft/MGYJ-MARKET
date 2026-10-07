# Lote 7 — Stock, calificaciones, estadísticas, imágenes como archivos y reclamos

## Cómo aplicar

```bash
# 1) Base de datos (no borra nada). Requiere haber corrido la 08.
mysql -u root -p mgyj_market_db < backend/database/09_stock_ratings_claims.sql

# 2) Backend
cd backend
npm run images:migrate   # pasa las imágenes base64 que ya existen a archivos (una sola vez)
npm test                 # 22 pruebas
npm run dev
```

La migración 09 deja con **1 unidad** los productos que ya estaban publicados (antes todos tenían stock 0).
Cada vendedor puede cambiar la cantidad editando el producto.

---

## 1. Stock: cantidad disponible al publicar

* **Publicar producto**: campo nuevo **"Cantidad disponible \*"** (1 a 9999).
* **Editar producto**: misma cantidad (0 a 9999; con 0 el producto aparece como agotado).
* **Publicación**: muestra "N unidades disponibles" o **Agotado**. Agotado → no se puede comprar ni agregar al carrito.
* **Catálogo**: insignia **Agotado** en la tarjeta. **Mis productos**: muestra las unidades de cada producto.
* **Carrito**: no deja pasar del stock (el botón + se bloquea) y avisa si ya no alcanza.

Cómo funciona por dentro (`services/stock.service.js`):

| Momento | Qué pasa con el stock |
|---|---|
| Checkout (se crea la orden) | Se **reservan** (descuentan) las unidades con un `UPDATE … WHERE prod_stock >= cantidad`. Si dos compradores van por la última unidad, solo uno la obtiene; el otro recibe "agotado". |
| Pago aprobado | Las unidades quedan vendidas. |
| Pago rechazado / anulado | Las unidades **vuelven** al stock. |
| El comprador abandona la página de Wompi | A los `STOCK_RESERVATION_MINUTES` (60 por defecto) la orden pasa a `EXPIRED` y las unidades vuelven. Antes se le pregunta a Wompi si sí se pagó. |
| Wompi aprueba tarde una orden vencida | Se respeta la venta (el dinero ya se cobró), se vuelven a descontar las unidades y, si ya no alcanzaban, se avisa al vendedor. |

El precio que se cobra siempre sale de la base de datos (el carrito ya no guarda el precio que manda el navegador).

## 2. Calificaciones de vendedor (ahora sí se guardan)

* Tabla nueva `order_seller_ratings`: una calificación (1–5 + comentario) por vendedor y pedido.
* Se califica al terminar la compra (pantalla de compra completada) o después desde **Mis compras**.
* El backend valida que el pedido sea del comprador, esté pagado y que ese vendedor haga parte del pedido.
* El promedio aparece en **Mis estadísticas** del vendedor y en su **perfil público** ("Calificación de compradores").

## 3. Estadísticas desde `orders`

`stats.model.js` ahora cuenta las compras reales (`orders` en estado PAID o COD_PENDING) y suma también la tabla vieja
`purchases` para no perder datos antiguos: panel de admin (Compras, Ventas totales), compras del comprador y total vendido del vendedor.

## 4. Errores en producción

`error.middleware.js`: con `NODE_ENV=production` los errores 500 salen como "Error interno del servidor".
Los errores de validación (400/404/409) siguen mostrando su mensaje. Ya no hay que editar el código para desplegar.

## 5. Imágenes como archivos

* Al publicar/editar, el navegador sigue enviando la imagen igual que antes; el backend la valida
  (JPG/PNG/WEBP/GIF reales, máx. 5 MB, máx. 5 imágenes) y la guarda en `backend/uploads/products/`.
  En MySQL solo queda la ruta (`/uploads/products/<id>.jpg`).
* Las imágenes que se quitan al editar se borran del disco.
* `npm run images:migrate` convierte las imágenes base64 que ya existen. Mientras no lo corras, las viejas siguen funcionando.
* **Copia de seguridad**: ahora debes respaldar la carpeta `backend/uploads/` además de la base de datos.
* Las fotos de perfil y las imágenes del chat siguen en base64 (no se tocaron).

## 6. Reclamos

* **Comprador** (Mis compras → "Tengo un problema con este pedido"): motivo + descripción. Solo para pedidos pagados en
  línea cuyo dinero sigue retenido (antes de confirmar la entrega). Puede retirarlo si el problema se soluciona.
* Mientras está **abierto**, el dinero de esa venta **no se libera** al vendedor (ni por confirmar entrega ni por los 7 días).
  Se avisa al vendedor.
* **Admin** → pestaña **Reclamos**:
  * *A favor del vendedor* → se libera el dinero al vendedor.
  * *A favor del comprador* → se reversa la venta (sale del saldo pendiente del vendedor), el pedido queda `REFUNDED`.
    El reembolso al comprador lo hace el admin (transferencia o anulación desde el panel de Wompi) y **debe anotar el comprobante**.
    No se automatizó porque no verifiqué en la documentación de Wompi una API de reembolsos para todos los medios de pago.

## Endpoints nuevos

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/payments/orders/:id/ratings` | Calificar a un vendedor del pedido |
| POST | `/api/payments/orders/:id/claims` | Abrir reclamo |
| POST | `/api/payments/claims/:id/cancel` | Retirar reclamo |
| GET | `/api/admin/claims` | Listar reclamos |
| PATCH | `/api/admin/claims/:id` | Resolver `{ decision: SELLER\|REFUND, note, refundReference }` |

`GET /api/payments/orders` y las respuestas de confirmar/consultar una orden ahora incluyen `sellers` y `claim`.

## Archivos

**Nuevos:** `database/09_stock_ratings_claims.sql`, `src/services/stock.service.js`, `src/services/claim.service.js`,
`src/models/rating.model.js`, `src/utils/imageStore.js`, `scripts/migrate-images-to-files.js`, `test/lote7.test.js`.

**Modificados (backend):** `app.js`, `controllers/{product,payment,cart,admin}.controller.js`, `models/{product,order,cart,stats}.model.js`,
`services/{payment,ledger,reconcile}.service.js`, `routes/{payment,admin}.routes.js`, `middlewares/error.middleware.js`,
`package.json`, `.env.example`, `.env` (STOCK_RESERVATION_MINUTES), `.gitignore`.

**Modificados (frontend):** `PublicarProducto`, `EditarProducto`, `DetalleProducto`, `Carrito`, `MisProductos`, `Dashboard`,
`CatalogoPublico`, `MisCompras`, `Checkout`, `Admin`, `PerfilVendedor`, `context/{ProductContext,CartContext}.tsx`, `vite.config.ts`.
