const pool = require("../config/database");
const { reverseOrder } = require("./payment.service");
const stock = require("./stock.service");

// ============================================================
// Cancelación por el comprador, ANTES de que se envíe el pedido.
//
//  • Solo pedidos pagados (en línea o contraentrega), sin entregar, sin
//    reclamo abierto y sin ningún envío registrado por los vendedores.
//  • En la misma transacción: se anulan las ventas en las billeteras
//    (envío incluido), las unidades vuelven al stock y queda la
//    devolución pendiente por lo que el comprador pagó en línea
//    (todo el pedido, o solo el envío si era contraentrega).
//  • El administrador hace la transferencia y anota el comprobante
//    (ver resolveRefund); el comprador recibe aviso en cada paso.
// ============================================================

class CancelError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

async function cancelByBuyer(orderId, buyerId, reason) {
  const cleanReason = String(reason || "").trim().slice(0, 255) || null;
  const conn = await pool.getConnection();
  let order;
  let refund = 0;
  try {
    await conn.beginTransaction();
    const [[o]] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [orderId]);
    if (!o || String(o.ord_buyer_id) !== String(buyerId)) throw new CancelError("Pedido no encontrado.", 404);
    if (!["PAID", "COD_PENDING"].includes(o.ord_status)) throw new CancelError("Este pedido ya no se puede cancelar.");
    if (o.ord_delivered_at) throw new CancelError("El pedido ya fue entregado: si hay un problema, abre un reclamo.");
    const [[shipped]] = await conn.query(`SELECT COUNT(*) AS n FROM order_shipments WHERE shp_order_id = ?`, [orderId]);
    if (Number(shipped.n)) throw new CancelError("El vendedor ya envió tu pedido, así que no se puede cancelar. Cuando llegue, si hay un problema, abre un reclamo.");
    const [[claims]] = await conn.query(`SELECT COUNT(*) AS n FROM order_claims WHERE clm_order_id = ? AND clm_status = 'OPEN'`, [orderId]);
    if (Number(claims.n)) throw new CancelError("Este pedido tiene un reclamo abierto.");

    await reverseOrder(conn, o, `Pedido #${o.ord_id} cancelado por el comprador antes del envío — se anula la venta`);
    await stock.restoreOrder(conn, o);
    await require("./coupon.service").releaseForOrder(conn, orderId);
    await conn.query(
      `UPDATE orders SET ord_status = 'CANCELLED', ord_cancelled_at = NOW(6), ord_cancel_reason = ? WHERE ord_id = ?`,
      [cleanReason, orderId]
    );
    // Lo que pasó por Wompi: todo el pedido, o solo el envío en contraentrega.
    refund = Math.round(Number(o.ord_amount_in_cents) / 100);
    if (refund > 0) {
      await conn.query(
        `INSERT INTO order_refunds (oref_order_id, oref_buyer_id, oref_amount, oref_origin) VALUES (?, ?, ?, 'BUYER_CANCEL')`,
        [orderId, buyerId, refund]
      );
    }
    order = o;
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  const [sellers] = await pool.query(
    `SELECT DISTINCT oit_seller_id AS id FROM order_items WHERE oit_order_id = ? AND oit_seller_id IS NOT NULL`,
    [orderId]
  );
  return { order, refund, sellerIds: sellers.map((s) => s.id), isCod: order.ord_status === "COD_PENDING" };
}

async function listRefunds(status = "PENDING") {
  const [rows] = await pool.query(
    `SELECT r.*, u.user_email AS email, CONCAT(u.user_first_name, ' ', u.user_last_name) AS buyer_name,
            o.ord_payment_method, o.ord_wompi_transaction_id, o.ord_cancel_reason
     FROM order_refunds r JOIN users u ON u.user_id = r.oref_buyer_id JOIN orders o ON o.ord_id = r.oref_order_id
     WHERE (? = 'ALL' OR r.oref_status = ?) ORDER BY r.oref_id DESC LIMIT 200`,
    [status, status]
  );
  return rows.map((r) => ({
    id: Number(r.oref_id),
    orderId: Number(r.oref_order_id),
    buyerName: r.buyer_name,
    email: r.email,
    amount: Number(r.oref_amount),
    status: r.oref_status,
    reference: r.oref_reference,
    paymentMethod: r.ord_payment_method,
    wompiTransactionId: r.ord_wompi_transaction_id,
    reason: r.ord_cancel_reason,
    createdAt: r.oref_created_at,
    processedAt: r.oref_processed_at,
  }));
}

async function resolveRefund(id, adminId, reference) {
  const ref = String(reference || "").trim().slice(0, 100);
  if (ref.length < 3) throw new CancelError("Anota el comprobante de la devolución (número de transferencia o de anulación en Wompi).", 400);
  const [r] = await pool.query(
    `UPDATE order_refunds SET oref_status = 'DONE', oref_reference = ?, oref_processed_by = ?, oref_processed_at = NOW(6)
     WHERE oref_id = ? AND oref_status = 'PENDING'`,
    [ref, adminId, id]
  );
  if (r.affectedRows !== 1) throw new CancelError("Esa devolución ya se marcó o no existe.");
  const [[row]] = await pool.query(`SELECT * FROM order_refunds WHERE oref_id = ?`, [id]);
  return row;
}

module.exports = { cancelByBuyer, listRefunds, resolveRefund, CancelError };
