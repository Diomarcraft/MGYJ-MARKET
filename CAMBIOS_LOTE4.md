# Lote 4 — un solo puerto + 2 bugs de productos

## Backend y frontend en el mismo puerto

Ahora **un solo comando** levanta todo:
```
cd backend
npm install
npm run dev
```
Abre `http://localhost:4000` — ahí está la app completa (ya no hace
falta correr `figma_frontend` por separado). El frontend sigue teniendo
recarga en caliente (hot reload) normal, está montado dentro del mismo
proceso de Node vía Vite en "modo middleware".

**Para ngrok, ahora solo necesitas UN túnel:**
```
ngrok http 4000
```
Ya no hay que exponer dos puertos ni preocuparte por configurar CORS —
todo sale del mismo origen.

Si alguna vez quieres volver a correrlos por separado (como antes), pon
`SERVE_FRONTEND=false` en `backend/.env` y vuelve a correr
`npm run dev` dentro de `figma_frontend` en otra terminal.

Qué cambió técnicamente: `backend/src/server.js` ahora monta Vite como
middleware de Express (necesita el paquete `vite`, que agregué a
`backend/package.json` — por eso el `npm install` de arriba es
importante). `backend/src/app.js` ajustó su manejo de rutas no
encontradas para que solo aplique a `/api/*` y deje el resto para Vite.
El frontend (`lib/api.ts`) ahora usa `/api` (relativo) en vez de
`http://localhost:4000/api` a secas, así que las llamadas funcionan
sin importar si abres la app por `localhost`, por ngrok, o por tu
dominio real el día de mañana.

## Los dos bugs de productos

**1. Imagen rota en el carrito y en el checkout.** La causa real: el
código que lee las imágenes de un producto fue reescrito en algún
punto (vi comentarios tipo "rescatamos el Base64 crudo" en
`product.model.js`, que yo no escribí así — si usaste otra IA o editor
para tocar ese archivo, tenlo en cuenta) para ser más tolerante con
datos guardados de forma rara, **pero el carrito seguía usando su
propia lógica vieja y más simple**, que no entendía esos mismos casos.
Por eso la página del producto sí mostraba la foto bien, pero el
carrito no. Unifiqué todo para que use una sola función compartida
(`parseImages`/`firstImage` en `product.model.js`), así nunca más se
desincronizan.

**2. Las especificaciones técnicas se borran al editar.** Encontré un
bug real en `EditarProducto.tsx`: el botón "Guardar Cambios" llamaba a
`updateProduct(...)` **sin esperar a que terminara** (le faltaba
`await`) y te mandaba de vuelta a "Mis Productos" de inmediato — si el
guardado fallaba por cualquier motivo, nunca te enterabas, simplemente
parecía que "se habían borrado". Ya lo arreglé: ahora espera la
respuesta del servidor, y si algo falla te muestra el error en la
pantalla en vez de fallar en silencio.

Si después de este arreglo todavía ves que las especificaciones no
aparecen justo al **crear** un producto nuevo (no al editar), revisa
que hayas llenado **ambos** campos de cada fila (Característica
**y** Valor) — si dejas uno vacío, esa fila no se guarda a propósito
(para no guardar especificaciones a medias). Avísame si sigue pasando
después de confirmar eso, con una captura de la publicación recién
creada.

## Un aviso honesto

Varios de los archivos que me mandaste (`product.model.js`,
`PublicarProducto.tsx`, entre otros) tenían cambios que yo no hice —
incluyendo comentarios literales como "BUSCA ESTA LÍNEA EN TU ARCHIVO"
que parecen instrucciones de otra herramienta/IA para pegar a mano.
Si vas a seguir usando algo más para editar el código entre nuestras
sesiones, cuéntamelo — así reviso esos cambios con cuidado en vez de
asumir que el archivo sigue siendo el que te entregué. Mezclar
parches de dos fuentes distintas es, de lejos, la causa más común de
los bugs que hemos ido encontrando (el dominio equivocado de Wompi,
la URL de ngrok mal puesta, y ahora este desajuste en las imágenes).

## Archivos modificados
- `backend/src/server.js` (reescrito — un solo puerto), `backend/src/app.js`
  (404 solo para /api), `backend/package.json` (+vite), `backend/.env`
  (+SERVE_FRONTEND, comentarios actualizados).
- `backend/src/models/product.model.js` (parseo de imágenes centralizado),
  `backend/src/models/cart.model.js` (usa esa misma función).
- `figma_frontend/src/lib/api.ts` (URL de API relativa),
  `figma_frontend/.env.example` (actualizado),
  `figma_frontend/src/app/components/EditarProducto.tsx` (await +
  manejo de errores al guardar).
