// Prueba de integración CONTRA MySQL real:  npm run test:db
//
// Recorre el flujo de dinero completo: checkout → reserva de stock →
// pago aprobado (Wompi) → billetera del vendedor → confirmación de
// entrega → retiro, más los casos raros (monto alterado, anulación de
// contraentrega, reservas acaparadas, enlace de recuperación).
//
// NO toca tu base de datos: crea una base temporal "<DB_NAME>_it_<hora>"
// copiando la ESTRUCTURA de la tuya (y los catálogos: roles, categorías…),
// corre ahí y la borra al terminar. Necesita un usuario MySQL con
// permiso de CREATE/DROP DATABASE (root en XAMPP lo tiene).
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const db = require("./helpers/testDb"); // fija el entorno de prueba ANTES de cargar la app

let app = {};

test("flujo de dinero completo contra MySQL", { skip: db.SKIP }, async (t) => {
  await db.setup();
  t.after(async () => {
    if (app.pool) await app.pool.end();
    await db.cleanup();
  });

  app = {
    pool: require("../src/config/database"),
    userModel: require("../src/models/user.model"),
    productModel: require("../src/models/product.model"),
    orderModel: require("../src/models/order.model"),
    walletModel: require("../src/models/wallet.model"),
    authModel: require("../src/models/auth.model"),
    stock: require("../src/services/stock.service"),
    payments: require("../src/services/payment.service"),
    withdrawals: require("../src/services/withdrawal.service"),
    claims: require("../src/services/claim.service"),
    settings: require("../src/services/settings.service"),
  };
  const { pool, userModel, productModel, orderModel, walletModel, authModel, stock, payments, withdrawals, claims, settings } = app;

  const uniq = Date.now().toString(36);
  const mkUser = (name, rol) => userModel.createUserTx({
    firstName: name, lastName: "Prueba", email: `${name}.${uniq}@test.local`, phone: null,
    passwordHash: "x", appRole: rol, username: `${name}_${uniq}`, documentNumber: `${name}${uniq}`.slice(0, 30),
  });
  const sellerId = await mkUser("vendedor", "vendedor");
  const buyerId = await mkUser("comprador", "comprador");
  const [[cat]] = await pool.query("SELECT cate_id FROM categories ORDER BY cate_id LIMIT 1");
  const productId = await productModel.create({
    sellerId, categoryId: cat.cate_id, name: "Portátil de prueba", description: "desc",
    price: 50000, stock: 20, images: [], specifications: [], location: "Bogotá",
  });

  const stockOf = async () => Number((await pool.query("SELECT prod_stock s FROM products WHERE prod_id = ?", [productId]))[0][0].s);
  const statusOf = async (id) => (await pool.query("SELECT ord_status s FROM orders WHERE ord_id = ?", [id]))[0][0].s;
  const wallet = () => walletModel.getWallet(sellerId);
  const newOrder = (qty, { cod = false, ref = `IT-${crypto.randomBytes(4).toString("hex")}` } = {}) => {
    const subtotal = 50000 * qty;
    const amountInCents = (cod ? 12000 : subtotal + 12000) * 100;
    return orderModel.createOrderTx({
      buyerId, items: [{ id: productId, name: "Portátil de prueba", sellerId, quantity: qty, price: 50000 }],
      subtotal, shipping: 12000, total: subtotal + 12000, amountInCents,
      paymentMethod: cod ? "COD" : "ONLINE", address: "Calle 1", city: "Bogotá", reference: ref,
    }).then((id) => ({ id, ref, amountInCents }));
  };
  const approve = (o, extra = {}) => payments.processWompiTransaction({
    id: `tx-${o.ref}`, reference: o.ref, status: "APPROVED", amount_in_cents: o.amountInCents,
    currency: "COP", payment_method_type: "CARD", ...extra,
  }, "WEBHOOK");

  await t.test("checkout reserva stock y no deja vender de más", async () => {
    const first = await newOrder(19);
    assert.strictEqual(await stockOf(), 1);
    await assert.rejects(newOrder(2), (err) => err.code === "OUT_OF_STOCK");
    // Un checkout nuevo del mismo comprador libera la reserva sin pagar.
    assert.strictEqual(await stock.releaseUnpaidOrdersOfBuyer(buyerId), 1);
    assert.strictEqual(await statusOf(first.id), "EXPIRED");
    assert.strictEqual(await stockOf(), 20);
  });

  let net;
  await t.test("pago aprobado: acredita una sola vez al vendedor (pendiente)", async () => {
    const order = await newOrder(2);
    const outcome = await approve(order);
    assert.ok(outcome.transitionedToPaid);
    assert.strictEqual(outcome.credited.length, 1);
    net = outcome.credited[0].net;
    assert.strictEqual(outcome.credited[0].gross, 100000);
    assert.ok(net > 0 && net < 100000);
    assert.strictEqual((await wallet()).pending, net);

    const again = await approve(order); // Wompi reintenta el webhook
    assert.ok(!again.transitionedToPaid);
    assert.strictEqual((await wallet()).pending, net);
    assert.ok(await productModel.hasPurchased(buyerId, productId));

    // Entrega confirmada: pasa a disponible (idempotente).
    const r1 = await payments.confirmDelivery(order.id, { actorId: buyerId, buyerId });
    const r2 = await payments.confirmDelivery(order.id, { actorId: buyerId, buyerId });
    assert.ok(r1.changed && !r2.changed);
    const w = await wallet();
    assert.strictEqual(w.pending, 0);
    assert.strictEqual(w.available, net);
  });

  await t.test("retiro simulado: descuenta del disponible y queda pagado", async () => {
    await walletModel.upsertPayoutAccount(sellerId, {
      type: "NEQUI", bankName: "Nequi", accountType: "AHORROS", number: "3001234567",
      holderName: "Vendedor Prueba", holderDocType: "CC", holderDocument: "123456789",
    });
    await assert.rejects(withdrawals.requestWithdrawal(sellerId, { amount: net + 1 }), /saldo/i);
    const wd = await withdrawals.requestWithdrawal(sellerId, { amount: net });
    assert.strictEqual(wd.status, "PAID");
    const w = await wallet();
    assert.strictEqual(w.available, 0);
    assert.strictEqual(w.withdrawn, net);
  });

  await t.test("monto alterado: la orden queda en revisión y no se acredita nada", async () => {
    const order = await newOrder(1);
    const outcome = await approve(order, { amount_in_cents: 100 });
    assert.ok(!outcome.transitionedToPaid);
    assert.strictEqual(await statusOf(order.id), "REVIEW");
    assert.strictEqual((await wallet()).pending, 0);
  });

  await t.test("contraentrega anulada: se cancela, devuelve el stock y anula la venta registrada", async () => {
    const before = await stockOf();
    const order = await newOrder(1, { cod: true });
    assert.strictEqual(await stockOf(), before - 1);
    assert.ok((await approve(order)).transitionedToPaid);
    assert.strictEqual(await statusOf(order.id), "COD_PENDING");
    await approve(order, { status: "VOIDED" });
    assert.strictEqual(await statusOf(order.id), "CANCELLED");
    assert.strictEqual(await stockOf(), before);
    const [[sale]] = await pool.query("SELECT sale_status FROM seller_sales WHERE sale_order_id = ?", [order.id]);
    assert.strictEqual(sale.sale_status, "REVERSED");
  });

  await t.test("contraentrega: registra venta y comisión; al entregar se descuenta la comisión", async () => {
    const bps = await settings.getCommissionBps();
    const before = await wallet();
    const order = await newOrder(2, { cod: true }); // 2 × $50.000 = $100.000
    const outcome = await approve(order);
    assert.ok(outcome.transitionedToPaid);
    assert.strictEqual(outcome.credited.length, 1);
    const reg = outcome.credited[0];
    const expectedCommission = Math.round((100000 * bps) / 10000);
    assert.strictEqual(reg.bucket, "COD");
    assert.strictEqual(reg.gross, 100000);
    assert.strictEqual(reg.commission, expectedCommission);
    assert.strictEqual(reg.net, 100000 - expectedCommission);
    if (bps === 500) assert.deepStrictEqual([reg.commission, reg.net], [5000, 95000]); // 5 %
    const [[sale]] = await pool.query(
      "SELECT sale_status, sale_payment_status, sale_buyer_id, sale_seller_id FROM seller_sales WHERE sale_order_id = ?", [order.id]
    );
    assert.deepStrictEqual(
      [sale.sale_status, sale.sale_payment_status, String(sale.sale_buyer_id), String(sale.sale_seller_id)],
      ["COD_PENDING", "COD", String(buyerId), String(sellerId)]
    );
    // Sin entrega todavía: la billetera no se mueve.
    assert.deepStrictEqual(await wallet(), before);

    const r = await payments.confirmDelivery(order.id, { actorId: buyerId, buyerId });
    assert.ok(r.changed);
    assert.strictEqual(r.codSettled.length, 1);
    const after = await wallet();
    assert.strictEqual(after.available, before.available - expectedCommission);
    assert.strictEqual(after.commission, before.commission + expectedCommission);
    assert.strictEqual(after.salesGross, before.salesGross + 100000);
    const [[settled]] = await pool.query("SELECT sale_status FROM seller_sales WHERE sale_order_id = ?", [order.id]);
    assert.strictEqual(settled.sale_status, "COD_SETTLED");
    // Idempotente: confirmar otra vez no cobra dos veces.
    await payments.confirmDelivery(order.id, { actorId: buyerId, buyerId });
    assert.strictEqual((await wallet()).available, after.available);
  });

  await t.test("contraentrega con reclamo: bloquea la entrega; a favor del vendedor liquida, a favor del comprador anula", async () => {
    const [[adminUser]] = await pool.query("SELECT user_id FROM users ORDER BY user_id LIMIT 1");
    // Reclamo resuelto a favor del vendedor.
    const o1 = await newOrder(1, { cod: true });
    await approve(o1);
    const claimId = await claims.openClaim({ orderId: o1.id, buyerId, reason: "NOT_AS_DESCRIBED", description: "No es el color que decía" });
    await assert.rejects(payments.confirmDelivery(o1.id, { actorId: buyerId, buyerId }), /reclamo abierto/i);
    const before = await wallet();
    await claims.resolveClaim({ claimId, adminId: adminUser.user_id, decision: "SELLER", note: "Producto correcto" });
    const [[s1]] = await pool.query("SELECT sale_status, sale_commission_amount c FROM seller_sales WHERE sale_order_id = ?", [o1.id]);
    assert.strictEqual(s1.sale_status, "COD_SETTLED");
    assert.strictEqual((await wallet()).available, before.available - Number(s1.c));

    // Reclamo resuelto a favor del comprador.
    const o2 = await newOrder(1, { cod: true });
    await approve(o2);
    const claim2 = await claims.openClaim({ orderId: o2.id, buyerId, reason: "NOT_RECEIVED", description: "Nunca llegó el pedido" });
    const mid = await wallet();
    await claims.resolveClaim({ claimId: claim2, adminId: adminUser.user_id, decision: "REFUND", refundReference: "DEV-001" });
    const [[s2]] = await pool.query("SELECT sale_status FROM seller_sales WHERE sale_order_id = ?", [o2.id]);
    assert.strictEqual(s2.sale_status, "REVERSED");
    assert.strictEqual(await statusOf(o2.id), "REFUNDED");
    assert.deepStrictEqual(await wallet(), mid);
    const latest = await claims.latestClaimsForOrders([o2.id]);
    assert.strictEqual(latest[o2.id].status, "RESOLVED_REFUND");
  });

  await t.test("administrador: retira cuando quiera; un vendedor normal sigue con sus tiempos", async () => {
    const adminId = await mkUser("admin", "admin");
    const adminProduct = await productModel.create({
      sellerId: adminId, categoryId: cat.cate_id, name: "Producto del admin", description: "desc",
      price: 40000, stock: 10, images: [], specifications: [], location: "Bogotá",
    });
    const buy = async () => {
      const ref = `IT-ADM-${crypto.randomBytes(4).toString("hex")}`;
      const id = await orderModel.createOrderTx({
        buyerId, items: [{ id: adminProduct, name: "Producto del admin", sellerId: adminId, quantity: 1, price: 40000 }],
        subtotal: 40000, shipping: 12000, total: 52000, amountInCents: 5200000,
        paymentMethod: "ONLINE", address: "Calle 1", city: "Bogotá", reference: ref,
      });
      return payments.processWompiTransaction({ id: `tx-${ref}`, reference: ref, status: "APPROVED", amount_in_cents: 5200000, currency: "COP" }, "WEBHOOK");
    };
    // Venta del admin: directo a "disponible", sin pasar por pendiente.
    const first = await buy();
    assert.strictEqual(first.credited[0].bucket, "AVAILABLE");
    const w1 = await walletModel.getWallet(adminId);
    assert.strictEqual(w1.pending, 0);
    assert.strictEqual(w1.available, first.credited[0].net);

    await walletModel.upsertPayoutAccount(adminId, {
      type: "NEQUI", bankName: "Nequi", accountType: "AHORROS", number: "3007654321",
      holderName: "Admin Prueba", holderDocType: "CC", holderDocument: "987654321",
    });
    assert.strictEqual((await withdrawals.requestWithdrawal(adminId, {})).status, "PAID");
    // Otra venta y otro retiro de inmediato: sin los días de espera.
    await buy();
    assert.strictEqual((await withdrawals.requestWithdrawal(adminId, {})).status, "PAID");
    assert.strictEqual((await walletModel.getWallet(adminId)).available, 0);

    // Una venta del admin que quedó pendiente (de antes) se libera sin esperar la fecha.
    const third = await buy();
    await pool.query(
      "UPDATE seller_sales SET sale_status = 'PENDING_RELEASE', sale_available_at = NOW(6) + INTERVAL 7 DAY WHERE sale_id = ?",
      [third.credited[0].saleId]
    );
    await pool.query(
      "UPDATE seller_wallets SET wal_available_balance = wal_available_balance - ?, wal_pending_balance = wal_pending_balance + ? WHERE wal_user_id = ?",
      [third.credited[0].net, third.credited[0].net, adminId]
    );
    await require("../src/services/ledger.service").releaseMaturedSales(pool, adminId);
    assert.strictEqual((await walletModel.getWallet(adminId)).available, third.credited[0].net);

    // El vendedor normal ya retiró en esta prueba: sigue con la espera entre retiros.
    const sellerOrder = await newOrder(1);
    await approve(sellerOrder);
    await payments.confirmDelivery(sellerOrder.id, { actorId: buyerId, buyerId });
    await assert.rejects(withdrawals.requestWithdrawal(sellerId, {}), (err) => err.code === "COOLDOWN");
  });

  await t.test("enlace de recuperación: un solo uso y se guarda solo el hash", async () => {
    const token = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    await authModel.createPasswordRecovery(sellerId, hash, 60);
    const [[row]] = await pool.query("SELECT pasr_token FROM password_recoveries WHERE pasr_user_id = ?", [sellerId]);
    assert.strictEqual(row.pasr_token, hash);
    assert.strictEqual(await authModel.inspectRecoveryToken(hash), "VALID");
    const [[v0]] = await pool.query("SELECT acce_token_version v FROM accesses WHERE acce_user_id = ?", [sellerId]);
    assert.strictEqual(await authModel.resetPasswordWithToken(hash, "nuevo-hash"), "OK");
    assert.strictEqual(await authModel.resetPasswordWithToken(hash, "otro-hash"), "USED");
    assert.strictEqual(await authModel.inspectRecoveryToken("f".repeat(64)), "INVALID");
    const access = await authModel.getAccessByUserId(sellerId);
    assert.strictEqual(access.acce_password_hash, "nuevo-hash");
    // Restablecer cierra las sesiones (sube la versión de sesión).
    const [[v1]] = await pool.query("SELECT acce_token_version v FROM accesses WHERE acce_user_id = ?", [sellerId]);
    assert.strictEqual(Number(v1.v), Number(v0.v) + 1);
  });
});
