const crypto = require("crypto");
const pool = require("../config/database");
const { asyncHandler } = require("../middlewares/error.middleware");
const wompi = require("../config/wompi");
const cartModel = require("../models/cart.model");
const orderModel = require("../models/order.model");
const notificationModel = require("../models/notification.model");
const userModel = require("../models/user.model");
const paymentService = require("../services/payment.service");
const ratingModel = require("../models/rating.model");
const claimService = require("../services/claim.service");
const webhookEvents = require("../services/webhookEvents.service");
const emails = require("../services/emails.service");
const stockService = require("../services/stock.service");
const { validateDelivery } = require("../utils/entrega");
const shippingService = require("../services/shipping.service");
const couponService = require("../services/coupon.service");

// ============================================================
// Flujo de pago (Wompi "Recibe pagos" — Web Checkout):
//
//  1. POST /checkout      → crea la orden PENDING con los precios de la
//                           BASE DE DATOS y firma de integridad.
//  2. El comprador paga en checkout.wompi.co (tarjeta, Nequi, PSE…).
//  3. Wompi confirma por dos vías, ambas verificadas en el backend:
//       a) POST /webhook  (evento transaction.updated, firma SHA256)
//       b) POST /orders/:id/confirm y GET /orders/:id/status, que
//          consultan la transacción directamente en la API de Wompi.
//     El navegador solo aporta el id de la transacción; su "resultado"
//     nunca se usa para acreditar dinero.
//  4. paymentService liquida la venta (5% comisión) y acredita la
//     billetera del vendedor, una sola vez.
// ============================================================

const createCheckout = asyncHandler(async (req, res) => {
  if (!wompi.isConfigured()) {
    return res.status(503).json({
      error: "La pasarela de pagos no está configurada todavía. Define WOMPI_PUBLIC_KEY y WOMPI_INTEGRITY_SECRET en backend/.env.",
    });
  }
  if (!wompi.keysMatchEnvironment()) {
    return res.status(503).json({ error: `Las llaves de Wompi no corresponden al ambiente "${wompi.ENV}" (WOMPI_ENV).` });
  }

  const { paymentMethod } = req.body;
  // Dirección, municipio (lista del DANE) y celular: el vendedor los
  // necesita para enviar. Ver utils/entrega.js.
  const delivery = validateDelivery(req.body);
  if (delivery.fields) {
    return res.status(400).json({ error: Object.values(delivery.fields).join(" "), fields: delivery.fields });
  }
  const { address, city, region, phone, cityCode } = delivery.value;
  if (!["contraentrega", "online"].includes(paymentMethod)) {
    return res.status(400).json({ error: "Método de pago inválido." });
  }

  const cartItems = await cartModel.getItems(req.userId);
  if (cartItems.length === 0) return res.status(400).json({ error: "Tu carrito está vacío." });

  // Libera las reservas de checkouts anteriores que este comprador dejó
  // sin pagar (una sola reserva activa por comprador).
  await stockService.releaseUnpaidOrdersOfBuyer(req.userId);

  // Precio y vendedor se toman de `products` en este momento, no de lo
  // que haya guardado el navegador en el carrito.
  const [rows] = await pool.query(
    `SELECT prod_id, prod_price, prod_seller_id, prod_name, prod_stock, prod_is_active, prod_deleted_at,
            prod_weight_kg, prod_length_cm, prod_width_cm, prod_height_cm
     FROM products WHERE prod_id IN (?)`,
    [cartItems.map((it) => it.id)]
  );
  const byId = new Map(rows.map((r) => [Number(r.prod_id), r]));
  const items = [];
  for (const it of cartItems) {
    const p = byId.get(Number(it.id));
    if (!p || !p.prod_is_active || p.prod_deleted_at) {
      return res.status(409).json({ error: `"${it.name}" ya no está disponible. Quítalo del carrito.` });
    }
    if (String(p.prod_seller_id) === String(req.userId)) {
      return res.status(409).json({ error: `No puedes comprar tu propio producto ("${p.prod_name}").` });
    }
    const qty = Number(it.quantity);
    if (!Number.isSafeInteger(qty) || qty < 1) return res.status(400).json({ error: "Cantidad inválida en el carrito." });
    // Con talla/color se mira el stock de esa combinación.
    const label = it.variantLabel ? `${p.prod_name} (${it.variantLabel})` : p.prod_name;
    if (!it.available) return res.status(409).json({ error: `"${label}" ya no está disponible. Quítalo del carrito y elige otra opción.` });
    const available = it.variantId ? Number(it.stock || 0) : Number(p.prod_stock || 0);
    if (available <= 0) return res.status(409).json({ error: `"${label}" está agotado. Quítalo de tu carrito.` });
    if (qty > available) {
      return res.status(409).json({ error: `Solo quedan ${available} unidad(es) de "${label}". Ajusta la cantidad en tu carrito.` });
    }
    items.push({
      id: p.prod_id, name: p.prod_name, sellerId: p.prod_seller_id, quantity: qty, price: Math.round(Number(p.prod_price)),
      variantId: it.variantId || null, variantLabel: it.variantLabel || null,
      weightKg: p.prod_weight_kg, lengthCm: p.prod_length_cm, widthCm: p.prod_width_cm, heightCm: p.prod_height_cm,
    });
  }

  const subtotal = items.reduce((sum, it) => sum + it.price * it.quantity, 0);
  // Envío de cada vendedor según su tarifa y el municipio del comprador.
  // Con Envia.com: la transportadora que eligió el comprador (se vuelve a
  // cotizar aquí; el precio nunca sale del navegador).
  const shippingQuote = await shippingService.quote(items, cityCode, undefined, {
    choices: req.body.shippingChoices,
    destination: { name: "Comprador MGYJ MARKET", phone, street: address },
  });
  const shipping = shippingQuote.total;
  const isCod = paymentMethod === "contraentrega";
  // Cupón (lo asume la plataforma; solo pagos en línea).
  let coupon = null;
  const couponCode = String(req.body.couponCode || "").trim();
  if (couponCode) {
    if (isCod) return res.status(400).json({ error: "Los cupones aplican solo a pagos en línea.", fields: { couponCode: "Solo en línea." } });
    const ev = await couponService.evaluate(couponCode, req.userId, subtotal);
    coupon = { id: ev.coupon.cpn_id, code: ev.coupon.cpn_code, discount: ev.discount };
  }
  const discount = coupon ? coupon.discount : 0;
  const total = subtotal + shipping - discount;
  // En contraentrega solo el envío pasa por Wompi; con envío gratis no hay
  // nada que cobrar en línea y Wompi no acepta pagos de $0.
  if (isCod && shipping === 0) {
    return res.status(400).json({ error: "Tu envío es gratis, así que este pedido se paga en línea (tarjeta, PSE o Nequi). La contraentrega necesita un envío pagado.", code: "COD_NEEDS_SHIPPING" });
  }
  const amountInCents = Math.round((isCod ? shipping : total) * 100);

  const reference = `MGYJ-${req.userId}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

  const orderId = await orderModel.createOrderTx({
    buyerId: req.userId,
    items,
    subtotal,
    shipping,
    total,
    amountInCents,
    paymentMethod: isCod ? "COD" : "ONLINE",
    address: address,
    city: city,
    phone,
    region,
    reference,
    shippingBySeller: shippingQuote.bySeller,
    discount,
    coupon: coupon && { ...coupon, userId: req.userId, subtotal },
  });

  const signature = wompi.buildIntegritySignature({ reference, amountInCents, currency: "COP" });

  res.status(201).json({
    orderId,
    reference,
    amountInCents,
    currency: "COP",
    publicKey: wompi.PUBLIC_KEY,
    signature,
    subtotal,
    shipping,
    discount,
    total,
    isCod,
    environment: wompi.ENV,
  });
});

// Efectos "de cara al usuario" que solo deben ocurrir UNA vez, cuando
// la orden pasa a pagada (los decide processWompiTransaction).
async function afterPaid(outcome) {
  if (!outcome?.transitionedToPaid) return;
  const order = outcome.order;
  try {
    await cartModel.clear(order.ord_buyer_id);
    await notificationModel.create({
      userId: order.ord_buyer_id,
      title: "Compra confirmada",
      content: outcome.status === "COD_PENDING"
        ? "Pagaste el envío. El resto del pedido lo pagas contraentrega."
        : "Tu pago fue aprobado. ¡Gracias por tu compra!",
    });
    await notifySellers(order, order.ord_buyer_id, outcome.credited || []);
    await emailPurchase(order, outcome.status === "COD_PENDING");
    // Pago aprobado tarde (la reserva había vencido) y ya no alcanzaban
    // las unidades: se le avisa al vendedor para que lo resuelva.
    for (const short of outcome.stockShortages || []) {
      const [[p]] = await pool.query(`SELECT prod_seller_id FROM products WHERE prod_id = ?`, [short.productId]);
      if (p) {
        await notificationModel.create({
          userId: p.prod_seller_id,
          title: "Revisa tu inventario",
          content: `El pedido #${order.ord_id} se pagó, pero faltaban ${short.missing} unidad(es) de "${short.name}". Contacta al comprador o actualiza tu stock.`,
        });
      }
    }
  } catch (err) {
    console.error("Pago registrado, pero falló una notificación:", err.message);
  }
}

// Consulta la transacción en la API oficial de Wompi y la procesa.
async function checkWithWompi(order, transactionId) {
  if (transactionId) {
    const tx = await wompi.fetchTransaction(transactionId);
    if (!tx) return { error: "Wompi no reconoce esa transacción.", code: 404 };
    if (tx.reference !== order.ord_wompi_reference) return { error: "La transacción no corresponde a este pedido.", code: 400 };
    const outcome = await paymentService.processWompiTransaction(tx, "API_CHECK");
    await afterPaid(outcome);
    return { outcome, tx };
  }
  // Sin id (el comprador cerró la pestaña): búsqueda por referencia (llave privada).
  const list = await wompi.findTransactionsByReference(order.ord_wompi_reference);
  let last = null;
  for (const tx of list) {
    const outcome = await paymentService.processWompiTransaction(tx, "API_CHECK");
    await afterPaid(outcome);
    last = { outcome, tx };
  }
  return last || {};
}

// Orden + vendedores (para poder calificarlos) + último reclamo.
async function orderView(row) {
  const [sellers, claims] = await Promise.all([
    ratingModel.sellersForOrders([row.ord_id]),
    claimService.latestClaimsForOrders([row.ord_id]),
  ]);
  return { ...orderModel.rowToOrder(row), sellers: sellers[row.ord_id] || [], claim: claims[row.ord_id] || null };
}

async function paymentSummary(orderId) {
  const [rows] = await pool.query(
    `SELECT pay_wompi_transaction_id, pay_status, pay_method_type, pay_amount_in_cents, pay_created_at
     FROM payments WHERE pay_order_id = ? ORDER BY pay_id DESC LIMIT 1`,
    [orderId]
  );
  const p = rows[0];
  return p
    ? { transactionId: p.pay_wompi_transaction_id, status: p.pay_status, method: p.pay_method_type, amount: Number(p.pay_amount_in_cents) / 100, createdAt: p.pay_created_at }
    : null;
}

// POST /orders/:id/confirm  { wompiTransactionId }
const confirmOrder = asyncHandler(async (req, res) => {
  const order = await orderModel.findById(req.params.id, req.userId);
  if (!order) return res.status(404).json({ error: "Pedido no encontrado." });

  const { wompiTransactionId } = req.body;
  if (!wompiTransactionId) return res.status(400).json({ error: "Falta el id de la transacción de Wompi." });

  try {
    const result = await checkWithWompi(order, String(wompiTransactionId));
    if (result.error) return res.status(result.code).json({ error: result.error });
  } catch (err) {
    console.error("Error consultando Wompi:", err.message);
    return res.status(502).json({ error: "No se pudo consultar el estado del pago con Wompi. Intenta de nuevo en unos segundos." });
  }

  const fresh = await orderModel.findById(req.params.id, req.userId);
  res.json({ order: await orderView(fresh), payment: await paymentSummary(fresh.ord_id) });
});

// GET /orders/:id/status — si sigue pendiente, vuelve a preguntar a Wompi.
const getOrderStatus = asyncHandler(async (req, res) => {
  let order = await orderModel.findById(req.params.id, req.userId);
  if (!order) return res.status(404).json({ error: "Pedido no encontrado." });

  if (order.ord_status === "PENDING") {
    try {
      const [p] = await pool.query(
        `SELECT pay_wompi_transaction_id FROM payments WHERE pay_order_id = ? ORDER BY pay_id DESC LIMIT 1`,
        [order.ord_id]
      );
      const txId = req.query.transactionId || p[0]?.pay_wompi_transaction_id || null;
      await checkWithWompi(order, txId ? String(txId) : null);
      order = await orderModel.findById(req.params.id, req.userId);
    } catch (err) {
      console.error("Error consultando Wompi:", err.message);
    }
  }
  res.json({ order: await orderView(order), payment: await paymentSummary(order.ord_id) });
});

// POST /webhook — evento "transaction.updated" de Wompi.
const webhook = asyncHandler(async (req, res) => {
  if (!wompi.verifyEventChecksum(req.body, wompi.EVENTS_SECRET, req.get("X-Event-Checksum"))) {
    return res.status(401).json({ error: "Firma de evento inválida." });
  }
  if (req.body?.event !== "transaction.updated") return res.json({ ok: true });

  const evTx = req.body?.data?.transaction;
  if (!evTx?.id) return res.json({ ok: true });

  // Defensa adicional: el estado se vuelve a leer en la API oficial.
  // Si la API no responde, se usa el evento (su firma ya se validó).
  let tx = null;
  try {
    tx = await wompi.fetchTransaction(evTx.id);
  } catch (err) {
    console.error("Webhook: no se pudo re-consultar la transacción, se usa el evento firmado:", err.message);
  }
  tx = tx || evTx;
  if (!tx.reference) return res.json({ ok: true });

  // Queda en la bitácora (webhook_events). Si el procesamiento falla se
  // responde 500 y Wompi reintenta; si ya se había procesado, no se repite.
  await webhookEvents.track("WOMPI_PAYMENTS", req.body, async () => {
    const outcome = await paymentService.processWompiTransaction(tx, "WEBHOOK");
    await afterPaid(outcome);
    return outcome.found;
  });
  res.json({ ok: true });
});

// POST /orders/:id/delivered — el comprador confirma que recibió el
// pedido: el dinero de los vendedores pasa de pendiente a disponible
// (contraentrega: se liquida la venta y se descuenta la comisión).
const confirmDelivery = asyncHandler(async (req, res) => {
  const result = await paymentService.confirmDelivery(req.params.id, { actorId: req.userId, buyerId: req.userId });
  if (result.changed) await notifyDelivery(req.params.id, result.released, result.codSettled);
  const fresh = await orderModel.findById(req.params.id, req.userId);
  res.json({ order: orderModel.rowToOrder(fresh), changed: result.changed });
});

async function emailDelivery(orderId, released, codSettled) {
  const bySeller = new Map();
  for (const r of released) bySeller.set(r.sellerId, { net: (bySeller.get(r.sellerId)?.net || 0) + r.net, isCod: false, commission: 0 });
  for (const c of codSettled) bySeller.set(c.sellerId, { net: 0, isCod: true, commission: (bySeller.get(c.sellerId)?.commission || 0) + c.commission });
  for (const [sellerId, info] of bySeller) {
    const seller = await userModel.findById(sellerId);
    if (seller) await emails.deliveryConfirmed({ to: seller.email, name: seller.first_name, orderId, ...info });
  }
}

async function notifyDelivery(orderId, released, codSettled = []) {
  emailDelivery(orderId, released, codSettled).catch((err) => console.error("Correo de entrega:", err.message));
  const codBySeller = new Map();
  for (const c of codSettled) codBySeller.set(c.sellerId, (codBySeller.get(c.sellerId) || 0) + c.commission);
  for (const [sellerId, commission] of codBySeller) {
    await notificationModel.create({
      userId: sellerId,
      title: "Entrega contraentrega confirmada",
      content: `Se confirmó la entrega del pedido #${orderId}. Se descontó la comisión de MGYJ ($${commission.toLocaleString("es-CO")} COP) de tu billetera.`,
    }).catch((err) => console.error("Entrega confirmada, pero falló una notificación:", err.message));
  }
  const bySeller = new Map();
  for (const r of released) bySeller.set(r.sellerId, (bySeller.get(r.sellerId) || 0) + r.net);
  for (const [sellerId, net] of bySeller) {
    await notificationModel.create({
      userId: sellerId,
      title: "Entrega confirmada",
      content: `Se confirmó la entrega del pedido #${orderId}. $${net.toLocaleString("es-CO")} COP ya están disponibles para retiro en tu billetera.`,
    }).catch((err) => console.error("Entrega confirmada, pero falló una notificación:", err.message));
  }
}

const getOrder = asyncHandler(async (req, res) => {
  const order = await orderModel.findById(req.params.id, req.userId);
  if (!order) return res.status(404).json({ error: "Pedido no encontrado." });
  res.json({ order: await orderView(order), payment: await paymentSummary(order.ord_id) });
});

// GET /orders — historial de compras del comprador (solo SUS pagos).
const listMyOrders = asyncHandler(async (req, res) => {
  const orders = await orderModel.listByBuyer(req.userId);
  const ids = orders.map((o) => o.id);
  const [sellers, claims, shipments, [refunds]] = await Promise.all([
    ratingModel.sellersForOrders(ids),
    claimService.latestClaimsForOrders(ids),
    orderModel.shipmentsForOrders(ids),
    ids.length
      ? pool.query(`SELECT oref_order_id, oref_amount, oref_status, oref_reference FROM order_refunds WHERE oref_order_id IN (?)`, [ids])
      : Promise.resolve([[]]),
  ]);
  const refundOf = (id) => {
    const r = refunds.find((x) => Number(x.oref_order_id) === Number(id));
    return r ? { amount: Number(r.oref_amount), status: r.oref_status, reference: r.oref_reference } : null;
  };
  res.json({ orders: orders.map((o) => ({ ...o, sellers: sellers[o.id] || [], claim: claims[o.id] || null, shipments: shipments[o.id] || [], refund: refundOf(o.id) })) });
});

// POST /orders/:id/ratings  { sellerId, score (1-5), comment? }
const rateSeller = asyncHandler(async (req, res) => {
  const { sellerId, score, comment } = req.body || {};
  await ratingModel.rateSeller({ orderId: req.params.id, buyerId: req.userId, sellerId, score, comment });
  const sellers = await ratingModel.sellersForOrders([Number(req.params.id)]);
  res.status(201).json({ sellers: sellers[req.params.id] || [] });
});

// POST /orders/:id/claims  { reason, description }
const openClaim = asyncHandler(async (req, res) => {
  const { reason, description } = req.body || {};
  await claimService.openClaim({ orderId: req.params.id, buyerId: req.userId, reason, description });
  const claims = await claimService.latestClaimsForOrders([Number(req.params.id)]);
  res.status(201).json({ claim: claims[req.params.id] || null });
});

// POST /claims/:id/cancel — el comprador retira su reclamo.
const cancelClaim = asyncHandler(async (req, res) => {
  await claimService.cancelClaim({ claimId: req.params.id, buyerId: req.userId });
  res.json({ ok: true });
});

// POST /shipping-quote { cityCode } — envío del carrito, por vendedor,
// para mostrarlo en el checkout antes de pagar.
const shippingQuote = asyncHandler(async (req, res) => {
  const cartItems = await cartModel.getItems(req.userId);
  if (cartItems.length === 0) return res.json({ total: 0, bySeller: [] });
  const [rows] = await pool.query(
    `SELECT p.prod_id, p.prod_price, p.prod_seller_id, CONCAT(u.user_first_name, ' ', u.user_last_name) AS seller_name,
            u.user_is_company, u.user_company_name, p.prod_weight_kg, p.prod_length_cm, p.prod_width_cm, p.prod_height_cm
     FROM products p JOIN users u ON u.user_id = p.prod_seller_id WHERE p.prod_id IN (?)`,
    [cartItems.map((it) => it.id)]
  );
  const byId = new Map(rows.map((r) => [Number(r.prod_id), r]));
  const items = cartItems
    .filter((it) => byId.has(Number(it.id)))
    .map((it) => {
      const p = byId.get(Number(it.id));
      return {
        sellerId: p.prod_seller_id, price: Number(p.prod_price), quantity: Number(it.quantity),
        weightKg: p.prod_weight_kg, lengthCm: p.prod_length_cm, widthCm: p.prod_width_cm, heightCm: p.prod_height_cm,
      };
    });
  const cityCode = /^\d{5}$/.test(String(req.body?.cityCode || "")) ? String(req.body.cityCode) : null;
  const quote = await shippingService.quote(items, cityCode, undefined, { choices: req.body?.choices });
  const names = new Map(rows.map((r) => [String(r.prod_seller_id), r.user_is_company && r.user_company_name ? r.user_company_name : r.seller_name]));
  res.json({ total: quote.total, bySeller: quote.bySeller.map((b) => ({ ...b, sellerName: names.get(String(b.sellerId)) || "Vendedor" })) });
});

// POST /orders/:id/cancel { reason } — el comprador cancela antes del envío.
const cancelOrder = asyncHandler(async (req, res) => {
  const cancelService = require("../services/cancel.service");
  const { order, refund, sellerIds } = await cancelService.cancelByBuyer(req.params.id, req.userId, req.body?.reason);
  const money = refund ? ` Te devolvemos $${refund.toLocaleString("es-CO")} COP en hasta 5 días hábiles.` : "";
  await notificationModel.create({ userId: req.userId, title: "Pedido cancelado", content: `Cancelaste el pedido #${order.ord_id}.${money}` });
  const buyer = await userModel.findById(req.userId);
  if (buyer) await emails.orderCancelledBuyer({ to: buyer.email, name: buyer.first_name, orderId: order.ord_id, refund });
  for (const sellerId of sellerIds) {
    await notificationModel.create({ userId: sellerId, title: "Pedido cancelado: no lo envíes", content: `El comprador canceló el pedido #${order.ord_id} antes del envío. Las unidades volvieron a tu inventario.` });
    const seller = await userModel.findById(sellerId);
    if (seller) await emails.orderCancelledSeller({ to: seller.email, name: seller.first_name, orderId: order.ord_id });
  }
  res.json({ ok: true, refund });
});

// POST /coupon { code } — vista previa del descuento sobre el carrito actual.
const previewCoupon = asyncHandler(async (req, res) => {
  const cartItems = await cartModel.getItems(req.userId);
  const subtotal = cartItems.filter((it) => it.available).reduce((sum, it) => sum + Math.round(it.price) * Number(it.quantity), 0);
  if (!subtotal) return res.status(400).json({ error: "Tu carrito está vacío." });
  const ev = await couponService.evaluate(req.body?.code, req.userId, subtotal);
  res.json({ code: ev.coupon.cpn_code, discount: ev.discount, label: ev.label });
});

const config = asyncHandler(async (req, res) => {
  res.json({
    configured: wompi.isConfigured(),
    environment: wompi.ENV,
    publicKey: wompi.PUBLIC_KEY,
    shipping: wompi.SHIPPING_FLAT_COP, // tarifa general; el real depende del vendedor y la ciudad (POST /shipping-quote)
    widgetScriptUrl: wompi.WIDGET_SCRIPT_URL,
  });
});

// Le avisa a cada vendedor qué vendió y cuánto entra a su billetera.
// Correos de la compra: al comprador (resumen) y a cada vendedor (su parte).
async function emailPurchase(order, isCod) {
  const [items] = await pool.query(
    `SELECT oi.oit_seller_id AS seller_id, oi.oit_quantity AS quantity, oi.oit_unit_price AS unit_price, CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), '')) AS name
     FROM order_items oi JOIN products p ON p.prod_id = oi.oit_product_id WHERE oi.oit_order_id = ?`,
    [order.ord_id]
  );
  const list = items.map((i) => ({ sellerId: i.seller_id, name: i.name, quantity: Number(i.quantity), unitPrice: Number(i.unit_price) }));
  const buyer = await userModel.findById(order.ord_buyer_id);
  if (buyer) {
    await emails.purchaseConfirmed({
      to: buyer.email, name: buyer.first_name, orderId: order.ord_id, items: list,
      subtotal: Number(order.ord_subtotal), shipping: Number(order.ord_shipping), total: Number(order.ord_total), isCod,
      discount: Number(order.ord_discount || 0),
    });
  }
  const buyerName = buyer ? userModel.rowToUser(buyer).nombre : "Un comprador";
  for (const sellerId of [...new Set(list.map((i) => i.sellerId).filter(Boolean))]) {
    const seller = await userModel.findById(sellerId);
    if (!seller) continue;
    await emails.saleNotice({
      to: seller.email, name: seller.first_name, orderId: order.ord_id, buyerName, isCod,
      items: list.filter((i) => String(i.sellerId) === String(sellerId)),
      address: order.ord_address, city: order.ord_city,
    });
  }
}

async function notifySellers(order, buyerId, credited) {
  const items = await orderModel.getItemsForNotification(order.ord_id);
  if (items.length === 0) return;

  const buyerRow = await userModel.findById(buyerId);
  const buyerName = buyerRow ? userModel.rowToUser(buyerRow).nombre : "Un comprador";

  const bySeller = new Map();
  for (const it of items) {
    if (!it.seller_id) continue;
    const list = bySeller.get(it.seller_id) || [];
    list.push(it);
    bySeller.set(it.seller_id, list);
  }

  for (const [sellerId, list] of bySeller) {
    const productsTxt = list.length === 1 ? `${list[0].quantity} × ${list[0].product_name}` : `${list.length} productos`;
    const mine = credited.filter((c) => String(c.sellerId) === String(sellerId));
    const shippingCredit = mine.filter((c) => c.shipping).reduce((s, c) => s + c.net, 0);
    const shippingTxt = shippingCredit ? ` El envío ($${shippingCredit.toLocaleString("es-CO")} COP) se abona a tu billetera sin comisión.` : "";
    if (mine[0]?.bucket === "COD") {
      const codItems = mine.filter((c) => !c.shipping);
      const gross = codItems.reduce((s, c) => s + c.gross, 0);
      const commission = codItems.reduce((s, c) => s + c.commission, 0);
      await notificationModel.create({
        userId: sellerId,
        title: "¡Vendiste un producto! (contraentrega)",
        content: `${buyerName} compró ${productsTxt}. Pedido #${order.ord_id}, pago contraentrega: cobra $${gross.toLocaleString("es-CO")} COP al entregar. ` +
          `La comisión de MGYJ (${Number((mine[0].rate * 100).toFixed(2))}%: $${commission.toLocaleString("es-CO")} COP) se descontará de tu billetera cuando se confirme la entrega.` + shippingTxt,
      });
      continue;
    }
    const net = mine.reduce((s, c) => s + c.net, 0);
    const pct = mine.length ? `${Number((mine[0].rate * 100).toFixed(2))}%` : "";
    const where = mine[0]?.bucket === "PENDING"
      ? " como saldo pendiente; quedará disponible cuando se confirme la entrega"
      : "";
    await notificationModel.create({
      userId: sellerId,
      title: "¡Vendiste un producto!",
      content: `${buyerName} compró ${productsTxt}. Pedido #${order.ord_id}.` +
        (net > 0 ? ` Se acreditaron $${net.toLocaleString("es-CO")} COP a tu billetera${where} (ya descontado el ${pct} de comisión).` : ""),
    });
  }
}

module.exports = { previewCoupon, cancelOrder, shippingQuote, rateSeller, openClaim, cancelClaim, afterPaid, createCheckout, confirmOrder, getOrderStatus, webhook, getOrder, listMyOrders, confirmDelivery, notifyDelivery, config };
