const router = require("express").Router();
const pool = require("../config/database");
const { asyncHandler } = require("../middlewares/error.middleware");
const { requireAuth, requireRole } = require("../middlewares/auth.middleware");
const notificationModel = require("../models/notification.model");
const userModel = require("../models/user.model");
const emails = require("../services/emails.service");

// ============================================================
// Ventas del vendedor y envíos con seguimiento.
//   GET  /api/sales/orders            pedidos con productos míos
//   POST /api/sales/orders/:id/ship   marcar mi parte como enviada
// ============================================================

const CARRIERS = [
  "Servientrega", "Coordinadora", "Interrapidísimo", "Envía", "TCC", "Deprisa", "4-72",
  "Entrega personal", "Otra",
];

router.use(requireAuth, requireRole("vendedor", "admin"));

router.get("/carriers", (req, res) => res.json({ carriers: CARRIERS }));

// Exportar mis ventas a Excel (CSV): ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
router.get("/export.csv", asyncHandler(async (req, res) => {
  const exp = require("../services/export.service");
  const filtros = { desde: req.query.desde, hasta: req.query.hasta };
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${exp.nombreArchivo("mis-ventas-mgyj", filtros)}"`,
    "Cache-Control": "no-store",
  });
  res.send(await exp.csvVendedor(req.userId, filtros));
}));

// Tarifas de envío del vendedor (ver shipping.service.js).
const shippingService = require("../services/shipping.service");
router.get("/shipping-settings", asyncHandler(async (req, res) => {
  res.json({ settings: await shippingService.getSettings(req.userId), defaults: shippingService.defaults() });
}));
router.put("/shipping-settings", asyncHandler(async (req, res) => {
  res.json({ settings: await shippingService.saveSettings(req.userId, req.body || {}) });
}));

router.get("/orders", asyncHandler(async (req, res) => {
  const [orders] = await pool.query(
    `SELECT DISTINCT o.* FROM orders o JOIN order_items oi ON oi.oit_order_id = o.ord_id
     WHERE oi.oit_seller_id = ? AND (o.ord_status IN ('PAID','COD_PENDING','REFUNDED') OR (o.ord_status = 'CANCELLED' AND o.ord_cancelled_at IS NOT NULL))
     ORDER BY o.ord_id DESC LIMIT 100`,
    [req.userId]
  );
  if (!orders.length) return res.json({ orders: [] });
  const ids = orders.map((o) => o.ord_id);
  const [items] = await pool.query(
    `SELECT oi.oit_order_id AS order_id, oi.oit_quantity AS quantity, oi.oit_unit_price AS unit_price, CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), '')) AS name, p.prod_id AS product_id
     FROM order_items oi JOIN products p ON p.prod_id = oi.oit_product_id
     WHERE oi.oit_order_id IN (?) AND oi.oit_seller_id = ?`,
    [ids, req.userId]
  );
  const [ships] = await pool.query(
    `SELECT * FROM order_shipments WHERE shp_order_id IN (?) AND shp_seller_id = ?`,
    [ids, req.userId]
  );
  const [charges] = await pool.query(
    `SELECT osc_order_id, osc_amount, osc_rule, osc_carrier, osc_service, osc_days FROM order_shipping_charges WHERE osc_order_id IN (?) AND osc_seller_id = ?`,
    [ids, req.userId]
  );
  const [claims] = await pool.query(
    `SELECT clm_order_id, clm_status FROM order_claims WHERE clm_order_id IN (?) AND clm_status = 'OPEN'`,
    [ids]
  );
  const buyers = {};
  for (const buyerId of [...new Set(orders.map((o) => o.ord_buyer_id))]) {
    const row = await userModel.findById(buyerId);
    buyers[buyerId] = row ? { name: userModel.rowToUser(row).nombre, phone: row.phone || "" } : { name: "Comprador", phone: "" };
  }
  res.json({
    orders: orders.map((o) => {
      const mine = items.filter((i) => i.order_id === o.ord_id).map((i) => ({
        productId: i.product_id, name: i.name, quantity: Number(i.quantity), unitPrice: Number(i.unit_price),
      }));
      const shp = ships.find((s) => s.shp_order_id === o.ord_id);
      return {
        id: o.ord_id,
        status: o.ord_status,
        paymentMethod: o.ord_payment_method,
        createdAt: o.ord_created_at,
        paidAt: o.ord_paid_at,
        deliveredAt: o.ord_delivered_at,
        cancelledAt: o.ord_cancelled_at || null,
        buyerName: buyers[o.ord_buyer_id].name,
        // Datos de entrega: los necesita el vendedor para despachar.
        address: o.ord_address,
        city: o.ord_city,
        region: o.ord_region || "",
        phone: o.ord_phone || buyers[o.ord_buyer_id].phone,
        items: mine,
        total: mine.reduce((s, i) => s + i.quantity * i.unitPrice, 0),
        // Envío que este vendedor cobró en el pedido (se le abona sin comisión).
        shippingCharge: Number(charges.find((c) => c.osc_order_id === o.ord_id)?.osc_amount || 0),
        // Transportadora que eligió el comprador (cotización con Envia.com).
        carrierChosen: (() => {
          const c = charges.find((x) => x.osc_order_id === o.ord_id);
          return c && c.osc_carrier ? { carrier: require("../services/envia.service").carrierName(c.osc_carrier), service: c.osc_service, days: c.osc_days } : null;
        })(),
        claimOpen: claims.some((c) => c.clm_order_id === o.ord_id),
        shipment: shp ? {
          carrier: shp.shp_carrier,
          trackingNumber: shp.shp_tracking_number || "",
          note: shp.shp_note || "",
          shippedAt: shp.shp_shipped_at,
        } : null,
      };
    }),
  });
}));

router.post("/orders/:id(\\d+)/ship", asyncHandler(async (req, res) => {
  const carrier = String(req.body?.carrier || "").trim();
  const trackingNumber = String(req.body?.trackingNumber || "").trim().slice(0, 60);
  const note = String(req.body?.note || "").trim().slice(0, 255) || null;
  if (!CARRIERS.includes(carrier)) return res.status(400).json({ error: "Elige la transportadora.", fields: { carrier: "Obligatoria." } });
  if (carrier !== "Entrega personal" && trackingNumber.length < 3) {
    return res.status(400).json({ error: "Escribe el número de guía.", fields: { trackingNumber: "Obligatorio." } });
  }
  if (trackingNumber && !/^[A-Za-z0-9\-\s]+$/.test(trackingNumber)) {
    return res.status(400).json({ error: "El número de guía solo puede tener letras, números y guiones.", fields: { trackingNumber: "Inválido." } });
  }

  const [[order]] = await pool.query(`SELECT * FROM orders WHERE ord_id = ?`, [req.params.id]);
  const [[mine]] = await pool.query(
    `SELECT COUNT(*) AS c FROM order_items WHERE oit_order_id = ? AND oit_seller_id = ?`,
    [req.params.id, req.userId]
  );
  if (!order || !Number(mine.c)) return res.status(404).json({ error: "Pedido no encontrado." });
  if (!["PAID", "COD_PENDING"].includes(order.ord_status)) {
    return res.status(409).json({ error: "Solo se pueden enviar pedidos pagados o contraentrega." });
  }
  if (order.ord_delivered_at) return res.status(409).json({ error: "Este pedido ya fue entregado." });

  // Se puede corregir la guía si se escribió mal (mismo vendedor, mismo pedido).
  const [result] = await pool.query(
    `INSERT INTO order_shipments (shp_order_id, shp_seller_id, shp_carrier, shp_tracking_number, shp_note)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE shp_carrier = VALUES(shp_carrier), shp_tracking_number = VALUES(shp_tracking_number), shp_note = VALUES(shp_note)`,
    [order.ord_id, req.userId, carrier, trackingNumber || null, note]
  );
  const firstTime = result.affectedRows === 1;

  const seller = userModel.rowToUser(req.userRow);
  const guide = trackingNumber ? ` Guía ${trackingNumber}.` : "";
  await notificationModel.create({
    userId: order.ord_buyer_id,
    title: firstTime ? "Tu pedido va en camino" : "Se actualizó el envío de tu pedido",
    content: `${seller.nombre} envió tu pedido #${order.ord_id} con ${carrier}.${guide}`,
  }).catch(() => {});
  const buyer = await userModel.findById(order.ord_buyer_id);
  if (buyer) {
    emails.orderShipped({
      to: buyer.email, name: buyer.first_name, orderId: order.ord_id, sellerName: seller.nombre, carrier, trackingNumber,
    }).catch(() => {});
  }
  res.json({ ok: true });
}));

module.exports = router;
module.exports.CARRIERS = CARRIERS;
