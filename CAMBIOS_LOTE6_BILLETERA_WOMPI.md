# Lote 6 — Especificaciones (hasta 10) + Billetera de vendedores con Wompi

## 0. Cómo aplicar (en orden)

```bash
# 1) Base de datos (no borra nada; solo agrega)
mysql -u root -p mgyj_market_db < backend/database/05_perfil_generos_pagos.sql   # si no lo habías corrido
mysql -u root -p mgyj_market_db < backend/database/06_billetera_vendedores.sql  # si no lo habías corrido
mysql -u root -p mgyj_market_db < backend/database/07_wallet_ledger_wompi.sql

# 2) Backend
cd backend
#   revisa las variables nuevas al final de .env (ya vienen agregadas; ver .env.example)
npm run wallet:encrypt-accounts   # cifra cuentas de retiro guardadas antes (si había)
npm run wallet:backfill           # liquida órdenes PAID anteriores (si había)
npm test                          # pruebas de comisión, firmas, cifrado, ledger y especificaciones
npm run dev
```

---

## 1. Análisis del código existente

### Especificaciones: por qué solo aparecían dos
La base de datos y el backend **sí guardaban la lista completa**
(`products.prod_specifications`, columna JSON). El problema estaba en el formulario:

* Cada fila del formulario es **una** especificación con **dos** campos: *nombre* y *valor*.
  En la captura, la fila 1 tenía `128GB SSD` en *nombre* y `6GB RAM` en *valor*, o sea que se
  guardó **una** especificación ("128GB SSD" → "6GB RAM"), que es justo lo que se ve en la publicación.
* Al publicar, `specs.filter(s => s.label.trim() && s.value.trim())` **descartaba en silencio**
  cualquier fila con solo uno de los dos campos. Si escribías una especificación por casilla,
  las demás desaparecían sin aviso.
* No había límite de 10 ni en el formulario ni en el backend, y la publicación las mostraba
  como lista de filas, no como recuadros.

**Corrección (flujo completo):**
| Capa | Cambio |
|---|---|
| Frontend | `EspecificacionesTecnicas.tsx` (nuevo, compartido): filas numeradas "Nombre → Valor", contador `n/10`, botón Agregar deshabilitado en 10, error explícito si una fila está incompleta. Usado por `PublicarProducto.tsx` y `EditarProducto.tsx` (editar carga TODAS las guardadas y permite modificar/eliminar/agregar). |
| Publicación | `DetalleProducto.tsx` usa `EspecificacionesGrid`: un recuadro por especificación, solo las que existen (1 → 1, 10 → 10), sin recuadros vacíos. |
| Backend | `utils/specifications.js`: valida en crear **y** editar (máx. 10, nombre ≤ 60, valor ≤ 120, fila incompleta = 400). Al leer, `parseStoredSpecifications` devuelve todas, sin inventar ni recortar. |
| Base de datos | Sin cambios: el JSON ya soportaba N elementos. |

### Estructura de datos relevante (antes de este lote)
* `users` + `users_roles`/`roles` (BUYER/SELLER/ADMIN ↔ comprador/vendedor/admin, `utils/roles.js`).
* `accesses`: usuario + `acce_password_hash` (bcrypt). Login → JWT `{ uid }` (7 días) guardado en
  `localStorage`; `requireAuth` recarga el usuario en cada petición (un bloqueo aplica de inmediato).
* `products.prod_seller_id → users`. Carrito: `carts`/`cart_items`.
* Compras: `orders` (comprador, total, referencia Wompi) + `order_items` (producto, **vendedor**, cantidad, precio).
* Billetera anterior (06): `payout_accounts` (número en texto plano) y `withdrawals`; la comisión se
  cobraba **al retirar**, el saldo se recalculaba sumando `order_items`, y no había libro de movimientos.

### Problemas encontrados en el flujo de pago anterior (corregidos)
1. El checkout usaba el precio guardado en el carrito (enviado por el navegador) → ahora usa `products.prod_price`.
2. No se comparaba el **monto** cobrado por Wompi contra el de la orden → ahora sí (si no coincide: estado `REVIEW`, no se acredita).
3. Webhook y confirmación podían procesar la misma orden en paralelo y duplicar notificaciones → ahora todo pasa por una
   transacción con `SELECT … FOR UPDATE` sobre la orden y llaves de idempotencia.
4. Un pago `PENDING` (Nequi/PSE tardan unos segundos) se mostraba como fallido → el checkout ahora reconsulta el estado.

---

## 2. Qué ofrece Wompi realmente (verificado en la documentación oficial)

| Necesidad | Producto Wompi | ¿Sandbox? | Notas |
|---|---|---|---|
| Cobrar al comprador | **Recibe pagos** (Web Checkout) | **Sí** — `https://sandbox.wompi.co/v1`, llaves `pub_test_`/`prv_test_`/`test_integrity_`/`test_events_` | Ya integrado. |
| Confirmar el pago | `GET /v1/transactions/{id}` + evento `transaction.updated` | **Sí** | Firma: SHA256(valores de `signature.properties` + `timestamp` + secreto de eventos); también llega en el header `X-Event-Checksum`. Wompi reintenta si no respondes 200. |
| Pagarle al vendedor | **Pagos a terceros (Payouts)** — producto aparte | **Sí** — `https://api.sandbox.payouts.wompi.co/v1` | Headers `x-api-key`, `user-principal-id`, `idempotency-key`. `POST /payouts`, `GET /banks`, `GET /accounts`, `GET /transactions/{reference}`. En sandbox se recarga saldo con `POST /accounts/balance-recharge` y se fuerza el resultado con `transactionStatus: APPROVED | FAILED`. |

**Lo que NO se puede asumir:**
* Las llaves de "Recibe pagos" **no sirven** para Pagos a terceros. Payouts debe estar **activado** en tu cuenta
  de comercio (se solicita a Wompi) y sus llaves salen de *Desarrollo › Desarrolladores › Pagos a terceros*.
  Si tu dashboard no muestra esa opción, todavía no lo tienes → usa `PAYOUT_MODE=simulated`.
* **Nequi como destino:** la página comercial de Payouts dice que admite Nequi, Daviplata y llaves Bre-B, pero la
  documentación técnica que revisé **no especifica** cómo se expresa Nequi en el JSON (qué `bankId` y `accountType`).
  El backend lo busca por nombre en `GET /banks` y envía el celular como cuenta de AHORROS; **verifícalo en tu sandbox**
  (o fija el `bankId` en `payout_accounts.poac_provider_bank_id`). Si no aparece, el retiro falla con un mensaje
  claro y el saldo vuelve al vendedor — nunca se inventa un id.
* El sandbox de Payouts **no mueve dinero real** (transacciones "falsas"). Un "retiro a Nequi" de prueba se puede
  simular en Wompi sandbox, pero **nunca llega a un Nequi real**.
* La "cuenta de prueba" de Nequi (`3991111111` aprobado / `3992222222` rechazado) es para **pagar** en sandbox,
  no para recibir desembolsos.

### Datos de prueba para pagar (sandbox "Recibe pagos")
* Tarjeta aprobada `4242 4242 4242 4242` · rechazada `4111 1111 1111 1111` (fecha futura, CVC 3 dígitos).
* Nequi aprobado `3991111111` · rechazado `3992222222`.
* PSE (en el checkout): "Banco que aprueba" / "Banco que rechaza".

---

## 3. Arquitectura del dinero (5 conceptos separados)

```
Comprador paga $100.000 ──► Wompi (Recibe pagos) ──► saldo del COMERCIO MGYJ en Wompi
          │                                              (dinero REAL, de la plataforma)
          ▼ evento firmado / consulta API
   payments (pago del comprador)
          ▼
   seller_sales: bruto 100.000 · 5% · comisión 5.000 · neto 95.000
          ▼
   seller_wallets + wallet_transactions (saldo CONTABLE del vendedor: +95.000)
          ▼ vendedor solicita retiro
   withdrawals ──► proveedor de desembolso (simulado | manual | Wompi Payouts)
          ▼
   MGYJ conserva los 5.000 (y el envío) en su saldo del comercio
```

* **Pago del comprador** → `payments` (+ `orders`). El comprador solo ve su orden/pago (`GET /api/payments/orders`).
* **Dinero recibido por la plataforma** → saldo del comercio MGYJ en Wompi. No es una tabla tuya; es dinero real
  en Wompi. Según Wompi, la "Wompi Cuenta" de Payouts usa justamente el saldo de "Recibe pagos".
* **Saldo contable del vendedor** → `seller_wallets` (resumen) + `wallet_transactions` (libro inmutable). Es un
  registro de lo que MGYJ le debe; **no es una cuenta bancaria**.
* **Comisión MGYJ** → `seller_sales.sale_commission_amount` por cada línea de pedido (+ vista `v_platform_commissions`).
* **Retiro/desembolso** → `withdrawals`, con referencia única (también idempotency-key en Wompi).

### Saldos de la billetera
| Saldo | Significado |
|---|---|
| Disponible | Se puede retirar ya. |
| Pendiente | Ventas en retención (`WALLET_HOLD_DAYS`, por defecto 0) + retiros en curso. |
| Retirado | Desembolsado con éxito. |
| Ventas / Comisiones | Acumulados brutos y 5% de MGYJ. |

### Seguridad aplicada
* Ningún dato de tarjeta, CVV ni clave bancaria pasa por el backend (se digitan solo en Wompi).
* El pago **solo** se acredita con la API de Wompi o con un evento de firma válida; el navegador solo aporta el id.
* Se compara el monto y la moneda cobrados contra la orden.
* Idempotencia: `UNIQUE(pay_wompi_transaction_id)`, `UNIQUE(sale_order_item_id)`, `UNIQUE(wtx_idempotency_key)`,
  `UNIQUE(wdrl_reference)` y bloqueo de la orden/billetera con `FOR UPDATE`.
* Toda variación de saldo ocurre en una transacción de MySQL y deja un movimiento en el ledger.
* No existe endpoint para escribir saldos; las rutas de billetera exigen JWT y rol vendedor/admin.
* Número de cuenta/celular cifrado con AES-256-GCM (`PAYOUT_ENCRYPTION_KEY`); la API solo devuelve los últimos 4.
* Un retiro con resultado incierto (red/5xx) **no** devuelve el saldo a ciegas: queda en proceso hasta que el
  webhook o la consulta de estado lo resuelvan.

---

## 4. Endpoints

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/payments/checkout` | Crear orden + datos firmados para Wompi |
| POST | `/api/payments/orders/:id/confirm` | Confirmar con la API de Wompi (id de la transacción) |
| GET | `/api/payments/orders/:id/status` | Consultar estado (reconsulta a Wompi si sigue pendiente) |
| GET | `/api/payments/orders` | Historial de compras del comprador |
| POST | `/api/payments/webhook` | Eventos de Wompi "Recibe pagos" |
| GET | `/api/wallet/summary` | Saldos, método de retiro, retiros y movimientos |
| GET | `/api/wallet/movements` | Movimientos (ledger) paginados |
| GET | `/api/wallet/sales` | Ventas liquidadas (bruto, %, comisión, neto, id Wompi) |
| GET/PUT | `/api/wallet/payout-account` | Ver (enmascarado) / guardar método de retiro |
| POST | `/api/wallet/withdrawals` | Solicitar retiro `{ amount? }` |
| GET | `/api/wallet/withdrawals[/:id]` | Retiros / estado de un retiro |
| POST | `/api/wallet/payouts/webhook` | Eventos de Wompi "Pagos a terceros" |
| GET | `/api/admin/finance` | Pagos, comisiones MGYJ, saldos de vendedores |
| GET | `/api/admin/withdrawals` | Todos los retiros |
| PATCH | `/api/admin/withdrawals/:id` | Resolver retiro MANUAL `{ state: PAID|FAILED }` |

---

## 5. Probar todo en sandbox (paso a paso)

1. En comercios.wompi.co activa **Modo Sandbox** y copia `pub_test_`, `prv_test_`, `test_integrity_`, `test_events_` al `.env`.
2. Expón tu backend con ngrok y pon como **URL de eventos**: `https://TU-NGROK/api/payments/webhook`.
3. Con un usuario vendedor publica un producto; con un comprador agrégalo al carrito y paga "online"
   con Nequi `3991111111` o la tarjeta `4242…`.
4. Verifica: `orders.ord_status = PAID`, una fila en `payments`, una en `seller_sales` (bruto/5%/neto) y un
   `SALE_CREDIT` en `wallet_transactions`. Reenvía el mismo evento desde el dashboard: no se duplica nada.
5. Como vendedor abre **Mi billetera**, configura Nequi/cuenta y solicita el retiro:
   * `PAYOUT_MODE=simulated` → queda **Pagado (PRUEBA)** al instante; con `SIMULATED_PAYOUT_RESULT=FAILED` el saldo vuelve.
   * `PAYOUT_MODE=wompi` (si tienes Payouts activo): llena las variables `WOMPI_PAYOUTS_*`, recarga saldo de prueba con
     `POST /accounts/balance-recharge`, configura `https://TU-NGROK/api/wallet/payouts/webhook` como URL de eventos de
     Payouts y usa `WOMPI_PAYOUTS_SANDBOX_STATUS=APPROVED|FAILED`.

**Solo se puede probar de forma simulada:** la llegada real del dinero al vendedor (en cualquier modo de prueba) y,
si no tienes Payouts activo, todo el tramo de desembolso.

---

## 6. Pasar a producción

1. `WOMPI_ENV=production` con llaves `pub_prod_`/`prv_prod_`/`prod_integrity_`/`prod_events_` (el backend rechaza el checkout si mezclas ambientes).
2. Desembolsos, elige uno:
   * **Wompi Pagos a terceros** (`PAYOUT_MODE=wompi`, `WOMPI_PAYOUTS_ENV=production`): contratar el producto, cuenta origen
     (Wompi Cuenta con saldo de "Recibe pagos", o Bancolombia/Occidente/Bogotá), usuarios con aprobación dual/2FA.
     Costo según su página: Wompi Cuenta $1.849 + 0,4% + IVA por transacción exitosa. Para Nequi sin pedir número de
     cuenta, Wompi ofrece la API Bre-B (`/v2/payouts` con llave del beneficiario) — se puede agregar como otro proveedor.
   * **Manual** (`PAYOUT_MODE=manual`): el admin transfiere desde la cuenta de la empresa y marca el retiro en
     `/api/admin/withdrawals/:id`. Sirve para empezar con poco volumen.
3. Define `WALLET_HOLD_DAYS` (p. ej. 3–7) para cubrir contracargos/retractos antes de liberar saldo.
4. Cambia `SHOW_REAL_ERRORS` a `false` en `error.middleware.js`.
5. Aspecto legal: recaudar dinero de terceros y luego dispersarlo tiene implicaciones tributarias (facturación de la
   comisión, retenciones) y regulatorias en Colombia. Valídalo con un contador/abogado antes de operar con dinero real.

## 7. Archivos

**Nuevos:** `database/07_wallet_ledger_wompi.sql`, `src/config/finance.js`, `src/utils/specifications.js`,
`src/utils/secureField.js`, `src/services/{ledger,payment,withdrawal}.service.js`, `src/services/payoutProviders.js`,
`scripts/backfill-wallets.js`, `scripts/encrypt-payout-accounts.js`, `test/finance.test.js`, `.env.example`,
`figma_frontend/src/app/components/EspecificacionesTecnicas.tsx`.

**Modificados:** `src/config/wompi.js`, `src/controllers/{payment,wallet,product,admin}.controller.js`,
`src/models/{wallet,order,product}.model.js`, `src/routes/{payment,wallet,admin}.routes.js`, `package.json`, `.env`
(variables nuevas al final), `figma_frontend/src/app/components/{MiBilletera,Checkout,PublicarProducto,EditarProducto,DetalleProducto}.tsx`.

**Fuentes Wompi:** [Ambientes y llaves](https://docs.wompi.co/docs/colombia/ambientes-y-llaves/) ·
[Eventos](https://docs.wompi.co/docs/colombia/eventos/) ·
[Datos de prueba](https://docs.wompi.co/en/docs/colombia/datos-de-prueba-en-sandbox/) ·
[Pagos a terceros: API](https://docs.wompi.co/en/docs/colombia/introduccion-pagos-a-terceros/) ·
[Primer lote](https://docs.wompi.co/en/docs/colombia/crea-tu-primer-lote/) ·
[Sandbox Payouts](https://docs.wompi.co/en/docs/colombia/sandbox-pagos-a-terceros/) ·
[Consultas](https://docs.wompi.co/en/docs/colombia/consultas-y-operaciones/) ·
[Eventos Payouts](https://docs.wompi.co/en/docs/colombia/eventos-pagos-a-terceros/) ·
[Bre-B](https://docs.wompi.co/en/docs/colombia/guia-integracion-breb/) ·
[Producto Payouts](https://wompi.com/es/co/soluciones/payouts)
