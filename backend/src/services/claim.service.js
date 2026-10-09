const pool = require("../config/database");
const notificationModel = require("../models/notification.model");
const { releaseOrderSales, settleCodSales } = require("./ledger.service");
const { reverseOrder } = require("./payment.service");

// ============================================================
// Reclamos del comprador ("el producto no llegó", "no es lo que
// decía la publicación"...).
//
//  1. El comprador abre el reclamo mientras el dinero del vendedor
//     sigue RETENIDO (pedido pagado en línea y venta aún pendiente).
//  2. Mientras esté ABIERTO, ese dinero no se libera: ni por la
//     confirmación de entrega ni por el plazo automático.
//  3. El administrador decide:
//       SELLER → el vendedor tenía razón: se libera su dinero.
//       REFUND → se le da la razón al comprador: la venta se reversa
//                (sale del saldo pendiente del vendedor) y el pedido
//                queda REFUNDED. La devolución del dinero al comprador
//                la hace el admin (transferencia o anulación en el
//                panel de Wompi) y anota el comprobante.
// ============================================================

const REASONS = {
  NOT_RECEIVED: "No recibí el producto",
  NOT_AS_DESCRIBED: "No es lo que decía la publicación",
  DAMAGED: "Llegó dañado o incompleto",
  OTHER: "Otro problema",
};

class ClaimError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

async function sellersOfOrder(conn, orderId) {
  const [rows] = await conn.query(
    `SELECT DISTINCT oit_seller_id AS id FROM order_items WHERE oit_order_id = ? AND oit_seller_id IS NOT NULL`,
    [orderId]
  );
  return rows.map((r) => r.id);
}

async function notifyMany(userIds, title, content) {
  for (const userId of userIds) {
    await notificationModel.create({ userId, title, content }).catch((err) => console.error("Notificación fallida:", err.message));
  }
}

async function openClaim({ orderId, buyerId, reason, description }) {
  if (!REASONS[reason]) throw new ClaimError("Selecciona el motivo del reclamo.", 400);
  const text = String(description || "").trim();
  if (text.length < 10) throw new ClaimError("Describe el problema (mínimo 10 caracteres).", 400);

  const conn = await pool.getConnection();
  let claimId;
  let sellers;
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [orderId]);
    if (!order || String(order.ord_buyer_id) !== String(buyerId)) throw new ClaimError("Pedido no encontrado.", 404);
    // En línea (PAID) o contraentrega (COD_PENDING).
    if (!["PAID", "COD_PENDING"].includes(order.ord_status)) {
      throw new ClaimError("Solo puedes abrir un reclamo de un pedido pagado o contraentrega.");
    }
    const [open] = await conn.query(`SELECT clm_id FROM order_claims WHERE clm_order_id = ? AND clm_status = 'OPEN'`, [orderId]);
    if (open.length) throw new ClaimError("Ya tienes un reclamo abierto para este pedido.");
    const [[held]] = await conn.query(
      `SELECT COUNT(*) AS c FROM seller_sales WHERE sale_order_id = ? AND sale_status IN ('PENDING_RELEASE','COD_PENDING')`,
      [orderId]
    );
    if (!Number(held.c)) {
      throw new ClaimError(order.ord_status === "COD_PENDING"
        ? "Esta venta contraentrega ya se liquidó (se confirmó la entrega). Escríbele al vendedor por el chat o contacta a soporte."
        : "El dinero de este pedido ya se le entregó al vendedor. Escríbele por el chat o contacta a soporte.");
    }
    const [result] = await conn.query(
      `INSERT INTO order_claims (clm_order_id, clm_buyer_id, clm_reason, clm_description) VALUES (?, ?, ?, ?)`,
      [orderId, buyerId, reason, text.slice(0, 1000)]
    );
    claimId = result.insertId;
    sellers = await sellersOfOrder(conn, orderId);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await notifyMany(
    sellers,
    "Reclamo en un pedido",
    `El comprador abrió un reclamo en el pedido #${orderId} (${REASONS[reason]}). El dinero de esa venta queda retenido hasta que se resuelva. Escríbele por el chat.`
  );
  return claimId;
}

async function cancelClaim({ claimId, buyerId }) {
  const [result] = await pool.query(
    `UPDATE order_claims SET clm_status = 'CANCELLED', clm_resolved_at = NOW(6), clm_resolution_note = 'Retirado por el comprador'
     WHERE clm_id = ? AND clm_buyer_id = ? AND clm_status = 'OPEN'`,
    [claimId, buyerId]
  );
  if (!result.affectedRows) throw new ClaimError("Reclamo no encontrado o ya cerrado.", 404);
}

/**
 * Resolución del administrador.
 * @param decision 'SELLER' | 'REFUND'
 */
async function resolveClaim({ claimId, adminId, decision, note, refundReference }) {
  if (!["SELLER", "REFUND"].includes(decision)) throw new ClaimError("Decisión inválida (SELLER o REFUND).", 400);
  if (decision === "REFUND" && !String(refundReference || "").trim()) {
    throw new ClaimError("Para dar la razón al comprador anota el comprobante de la devolución.", 400);
  }

  const conn = await pool.getConnection();
  let claim;
  let sellers;
  let released = [];
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query(`SELECT * FROM order_claims WHERE clm_id = ? FOR UPDATE`, [claimId]);
    if (!c) throw new ClaimError("Reclamo no encontrado.", 404);
    if (c.clm_status !== "OPEN") throw new ClaimError("Este reclamo ya fue cerrado.");
    claim = c;
    const [[order]] = await conn.query(`SELECT * FROM orders WHERE ord_id = ? FOR UPDATE`, [c.clm_order_id]);

    await conn.query(
      `UPDATE order_claims SET clm_status = ?, clm_resolution_note = ?, clm_refund_reference = ?,
         clm_resolved_by = ?, clm_resolved_at = NOW(6)
       WHERE clm_id = ?`,
      [
        decision === "SELLER" ? "RESOLVED_SELLER" : "RESOLVED_REFUND",
        note ? String(note).slice(0, 500) : null,
        decision === "REFUND" ? String(refundReference).trim().slice(0, 100) : null,
        adminId,
        claimId,
      ]
    );

    if (decision === "SELLER") {
      released = await releaseOrderSales(conn, order.ord_id);
      // Contraentrega a favor del vendedor: la venta se liquida (comisión).
      await settleCodSales(conn, order.ord_id);
    } else {
      await reverseOrder(conn, order, `Reclamo #${claimId} a favor del comprador — se reversa la venta del pedido #${order.ord_id}`);
      await conn.query(`UPDATE orders SET ord_status = 'REFUNDED' WHERE ord_id = ?`, [order.ord_id]);
    }
    sellers = await sellersOfOrder(conn, order.ord_id);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const orderId = claim.clm_order_id;
  if (decision === "SELLER") {
    await notifyMany([claim.clm_buyer_id], "Reclamo resuelto", `Revisamos tu reclamo del pedido #${orderId} y se resolvió a favor del vendedor.${note ? ` ${note}` : ""}`);
    await notifyMany(sellers, "Reclamo resuelto a tu favor", `El reclamo del pedido #${orderId} se resolvió a tu favor. El dinero ya está disponible en tu billetera.`);
  } else {
    await notifyMany([claim.clm_buyer_id], "Reembolso aprobado", `Tu reclamo del pedido #${orderId} se resolvió a tu favor. Comprobante de la devolución: ${refundReference}.`);
    await notifyMany(sellers, "Reclamo resuelto a favor del comprador", `El reclamo del pedido #${orderId} se resolvió a favor del comprador. La venta quedó anulada en tu billetera.`);
  }
  return { released };
}

function rowToClaim(r) {
  return {
    id: r.clm_id,
    orderId: r.clm_order_id,
    reason: r.clm_reason,
    reasonLabel: REASONS[r.clm_reason] || r.clm_reason,
    description: r.clm_description,
    status: r.clm_status,
    resolutionNote: r.clm_resolution_note,
    refundReference: r.clm_refund_reference,
    createdAt: r.clm_created_at,
    resolvedAt: r.clm_resolved_at,
  };
}

// Último reclamo de cada pedido (para "Mis compras").
async function latestClaimsForOrders(orderIds) {
  if (!orderIds.length) return {};
  const [rows] = await pool.query(
    `SELECT c.* FROM order_claims c
     JOIN (SELECT clm_order_id, MAX(clm_id) AS max_id FROM order_claims WHERE clm_order_id IN (?) GROUP BY clm_order_id) m
       ON m.max_id = c.clm_id`,
    [orderIds]
  );
  const map = {};
  for (const r of rows) map[r.clm_order_id] = rowToClaim(r);
  return map;
}

async function listForAdmin(status) {
  const [rows] = await pool.query(
    `SELECT c.*, o.ord_total, o.ord_subtotal, o.ord_payment_method, u.user_email AS buyer_email,
            (SELECT GROUP_CONCAT(DISTINCT su.user_email) FROM order_items oi JOIN users su ON su.user_id = oi.oit_seller_id
              WHERE oi.oit_order_id = c.clm_order_id) AS seller_emails,
            (SELECT GROUP_CONCAT(CONCAT(oi.oit_quantity, ' × ', CONCAT(p.prod_name, COALESCE(CONCAT(' (', oi.oit_variant_label, ')'), ''))) SEPARATOR ', ') FROM order_items oi
              JOIN products p ON p.prod_id = oi.oit_product_id WHERE oi.oit_order_id = c.clm_order_id) AS items_text
     FROM order_claims c
     JOIN orders o ON o.ord_id = c.clm_order_id
     JOIN users u ON u.user_id = c.clm_buyer_id
     ${status ? "WHERE c.clm_status = ?" : ""}
     ORDER BY (c.clm_status = 'OPEN') DESC, c.clm_id DESC LIMIT 100`,
    status ? [status] : []
  );
  return rows.map((r) => ({
    ...rowToClaim(r),
    buyerEmail: r.buyer_email,
    sellerEmails: r.seller_emails || "",
    itemsText: r.items_text || "",
    orderTotal: Number(r.ord_total),
    paymentMethod: r.ord_payment_method,
    orderSubtotal: Number(r.ord_subtotal),
  }));
}

module.exports = { REASONS, ClaimError, openClaim, cancelClaim, resolveClaim, latestClaimsForOrders, listForAdmin };
