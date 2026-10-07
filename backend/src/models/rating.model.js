const pool = require("../config/database");

// Calificaciones del comprador al vendedor, una por vendedor y pedido
// (tabla order_seller_ratings, migración 09). El promedio también
// incluye la tabla original seller_ratings (compras del sistema viejo).

class RatingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

const RATEABLE_STATUSES = ["PAID", "COD_PENDING"];

function sellerDisplayName(r) {
  return r.is_company && r.company_name ? r.company_name : `${r.first_name || ""} ${r.last_name || ""}`.trim();
}

// Vendedores de un pedido, con la calificación que ya les dio el comprador.
async function sellersForOrders(orderIds) {
  if (!orderIds.length) return {};
  const [rows] = await pool.query(
    `SELECT DISTINCT oi.oit_order_id AS order_id, u.user_id AS id, u.user_first_name AS first_name,
            u.user_last_name AS last_name, u.user_is_company AS is_company, u.user_company_name AS company_name,
            r.osr_score AS score
     FROM order_items oi
     JOIN users u ON u.user_id = oi.oit_seller_id
     LEFT JOIN order_seller_ratings r ON r.osr_order_id = oi.oit_order_id AND r.osr_seller_id = u.user_id
     WHERE oi.oit_order_id IN (?)`,
    [orderIds]
  );
  const map = {};
  for (const r of rows) {
    (map[r.order_id] = map[r.order_id] || []).push({
      id: r.id,
      name: sellerDisplayName(r),
      rated: r.score != null,
      score: r.score != null ? Number(r.score) : null,
    });
  }
  return map;
}

async function rateSeller({ orderId, buyerId, sellerId, score, comment }) {
  const s = Number(score);
  if (!Number.isInteger(s) || s < 1 || s > 5) throw new RatingError("La calificación debe ser de 1 a 5 estrellas.");
  const text = comment ? String(comment).trim().slice(0, 500) : null;

  const [[order]] = await pool.query(`SELECT ord_status, ord_buyer_id FROM orders WHERE ord_id = ?`, [orderId]);
  if (!order || String(order.ord_buyer_id) !== String(buyerId)) throw new RatingError("Pedido no encontrado.", 404);
  if (!RATEABLE_STATUSES.includes(order.ord_status)) {
    throw new RatingError("Solo puedes calificar pedidos pagados.", 409);
  }
  const [[item]] = await pool.query(
    `SELECT 1 AS ok FROM order_items WHERE oit_order_id = ? AND oit_seller_id = ? LIMIT 1`,
    [orderId, sellerId]
  );
  if (!item) throw new RatingError("Ese vendedor no hace parte de este pedido.", 400);

  try {
    await pool.query(
      `INSERT INTO order_seller_ratings (osr_order_id, osr_seller_id, osr_buyer_id, osr_score, osr_comment)
       VALUES (?, ?, ?, ?, ?)`,
      [orderId, sellerId, buyerId, s, text || null]
    );
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") throw new RatingError("Ya calificaste a este vendedor en este pedido.", 409);
    throw err;
  }
}

// Promedio de calificaciones de un vendedor (sistema nuevo + viejo).
async function sellerAverage(sellerId) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS c, COALESCE(SUM(score), 0) AS total FROM (
       SELECT osr_score AS score FROM order_seller_ratings WHERE osr_seller_id = ?
       UNION ALL
       SELECT sera_score AS score FROM seller_ratings WHERE sera_seller_id = ? AND sera_is_active = 1
     ) t`,
    [sellerId, sellerId]
  );
  const count = Number(row.c);
  return { average: count ? Math.round((Number(row.total) / count) * 10) / 10 : 0, count };
}

// Promedio de varios vendedores a la vez (para el catálogo).
async function averagesForSellers(sellerIds) {
  if (!sellerIds.length) return {};
  let rows;
  try {
    [rows] = await pool.query(
    `SELECT seller_id, COUNT(*) AS c, AVG(score) AS avg FROM (
       SELECT osr_seller_id AS seller_id, osr_score AS score FROM order_seller_ratings WHERE osr_seller_id IN (?)
       UNION ALL
       SELECT sera_seller_id, sera_score FROM seller_ratings WHERE sera_seller_id IN (?) AND sera_is_active = 1
     ) t GROUP BY seller_id`,
    [sellerIds, sellerIds]
  );
  } catch (err) {
    // Si aún no se ejecutó la migración 09, el catálogo sigue funcionando.
    if (err.code === "ER_NO_SUCH_TABLE") return {};
    throw err;
  }
  const map = {};
  for (const r of rows) map[r.seller_id] = { average: Math.round(Number(r.avg) * 10) / 10, count: Number(r.c) };
  return map;
}

module.exports = { RatingError, sellersForOrders, rateSeller, sellerAverage, averagesForSellers };
