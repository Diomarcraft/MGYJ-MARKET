const pool = require("../config/database");
const stock = require("../services/stock.service");

async function createOrderTx({ buyerId, items, subtotal, shipping, total, amountInCents, paymentMethod, address, city, phone = null, region = null, reference, status = "PENDING", shippingBySeller = [], discount = 0, coupon = null }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.query(
      `INSERT INTO orders
        (ord_buyer_id, ord_status, ord_subtotal, ord_shipping, ord_discount, ord_total, ord_amount_in_cents,
         ord_stock_reserved, ord_payment_method, ord_address, ord_city, ord_phone, ord_region, ord_wompi_reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
      [buyerId, status, subtotal, shipping, discount, total, amountInCents, paymentMethod, address, city, phone, region, reference]
    );
    const orderId = result.insertId;

    // Reserva las unidades en la misma transacción: si alguna ya no
    // alcanza, no se crea la orden (rollback) y el comprador recibe 409.
    await stock.reserveItems(conn, items);

    for (const it of items) {
      await conn.query(
        `INSERT INTO order_items (oit_order_id, oit_product_id, oit_variant_id, oit_variant_label, oit_seller_id, oit_quantity, oit_unit_price)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, it.id, it.variantId || null, it.variantLabel || null, it.sellerId || null, it.quantity, it.price]
      );
    }

    // Cupón: se vuelve a validar con el cupón bloqueado (dos pagos a la
    // vez no pueden pasarse del límite de usos) y se aparta este uso.
    if (coupon) {
      const couponService = require("../services/coupon.service");
      const ev = await couponService.evaluate(coupon.code, coupon.userId, coupon.subtotal, { conn, lock: true });
      if (ev.discount !== coupon.discount) throw new couponService.CouponError("El cupón cambió. Vuelve a intentarlo.", 409);
      await couponService.reserve(conn, { couponId: coupon.id, userId: coupon.userId, orderId, amount: coupon.discount });
    }

    // Envío que cobra cada vendedor (se le paga a él al liquidar).
    for (const sh of shippingBySeller) {
      await conn.query(
        `INSERT INTO order_shipping_charges (osc_order_id, osc_seller_id, osc_amount, osc_rule, osc_carrier, osc_service, osc_days)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, sh.sellerId, sh.amount, sh.rule, sh.choice?.carrier || null, sh.choice?.service || null, sh.choice?.days || null]
      );
    }

    await conn.commit();
    return orderId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

function rowToOrder(row) {
  if (!row) return null;
  return {
    id: row.ord_id,
    status: row.ord_status,
    subtotal: Number(row.ord_subtotal),
    shipping: Number(row.ord_shipping),
    total: Number(row.ord_total),
    discount: Number(row.ord_discount || 0),
    paymentMethod: row.ord_payment_method,
    address: row.ord_address,
    city: row.ord_city,
    phone: row.ord_phone || "",
    region: row.ord_region || "",
    createdAt: row.ord_created_at,
    paidAt: row.ord_paid_at || null,
    deliveredAt: row.ord_delivered_at || null,
    cancelledAt: row.ord_cancelled_at || null,
  };
}

async function findByReference(reference) {
  const [rows] = await pool.query(`SELECT * FROM orders WHERE ord_wompi_reference = ? LIMIT 1`, [reference]);
  return rows[0] || null;
}

async function findById(id, buyerId) {
  const [rows] = await pool.query(`SELECT * FROM orders WHERE ord_id = ? AND ord_buyer_id = ? LIMIT 1`, [id, buyerId]);
  return rows[0] || null;
}

// Para avisarle a cada vendedor qué le vendieron — agrupado por
// vendedor, con el nombre del producto para el mensaje.
async function getItemsForNotification(orderId) {
  const [rows] = await pool.query(
    `SELECT oi.oit_seller_id AS seller_id, oi.oit_quantity AS quantity, CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), '')) AS product_name
     FROM order_items oi
     JOIN products p ON p.prod_id = oi.oit_product_id
     WHERE oi.oit_order_id = ?`,
    [orderId]
  );
  return rows;
}

async function markStatus(reference, status, wompiTransactionId, realPaymentMethod) {
  await pool.query(
    `UPDATE orders SET
       ord_status = ?,
       ord_wompi_transaction_id = COALESCE(?, ord_wompi_transaction_id),
       ord_payment_method = COALESCE(?, ord_payment_method)
     WHERE ord_wompi_reference = ?`,
    [status, wompiTransactionId || null, realPaymentMethod || null, reference]
  );
}

// Historial de compras del comprador: solo ve su pago y sus productos
// (nunca comisiones ni saldos de vendedores).
async function listByBuyer(buyerId, limit = 50) {
  const [orders] = await pool.query(
    `SELECT * FROM orders WHERE ord_buyer_id = ? ORDER BY ord_id DESC LIMIT ?`,
    [buyerId, limit]
  );
  if (orders.length === 0) return [];
  const [items] = await pool.query(
    `SELECT oi.oit_order_id AS order_id, oi.oit_product_id AS product_id, oi.oit_quantity AS quantity,
            oi.oit_unit_price AS unit_price, CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), '')) AS name
     FROM order_items oi JOIN products p ON p.prod_id = oi.oit_product_id
     WHERE oi.oit_order_id IN (?)`,
    [orders.map((o) => o.ord_id)]
  );
  return orders.map((o) => ({
    ...rowToOrder(o),
    items: items
      .filter((i) => i.order_id === o.ord_id)
      .map((i) => ({ productId: i.product_id, name: i.name, quantity: i.quantity, unitPrice: Number(i.unit_price) })),
  }));
}

// Envíos de un conjunto de pedidos: { [orderId]: [{ sellerId, carrier, trackingNumber, note, shippedAt }] }
async function shipmentsForOrders(orderIds) {
  if (!orderIds.length) return {};
  const [rows] = await pool.query(
    `SELECT shp_order_id, shp_seller_id, shp_carrier, shp_tracking_number, shp_note, shp_shipped_at
     FROM order_shipments WHERE shp_order_id IN (?)`,
    [orderIds]
  );
  const map = {};
  for (const r of rows) {
    (map[r.shp_order_id] = map[r.shp_order_id] || []).push({
      sellerId: String(r.shp_seller_id),
      carrier: r.shp_carrier,
      trackingNumber: r.shp_tracking_number || "",
      note: r.shp_note || "",
      shippedAt: r.shp_shipped_at,
    });
  }
  return map;
}

module.exports = {
  shipmentsForOrders, createOrderTx, rowToOrder, findByReference, findById, getItemsForNotification, markStatus, listByBuyer };
