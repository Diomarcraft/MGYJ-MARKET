const pool = require("../config/database");
const ratingModel = require("./rating.model");

// Las compras nuevas viven en `orders` / `order_items` (desde el lote 5).
// Las tablas originales `purchases` / `purchase_items` se siguen sumando
// para no perder datos viejos que hubieran quedado ahí.
const SOLD_STATUSES = "('PAID','COD_PENDING')";

async function adminOverview() {
  const [[{ c: totalUsers }]] = await pool.query(`SELECT COUNT(*) AS c FROM users`);
  const [[{ c: activeProducts }]] = await pool.query(`SELECT COUNT(*) AS c FROM products WHERE prod_is_active = 1 AND prod_deleted_at IS NULL`);
  const [[{ c: totalConversations }]] = await pool.query(`SELECT COUNT(*) AS c FROM conversations`);
  const [[{ c: totalMessages }]] = await pool.query(`SELECT COUNT(*) AS c FROM messages`);

  const [[orders]] = await pool.query(
    `SELECT COUNT(*) AS c, COALESCE(SUM(ord_subtotal), 0) AS total FROM orders WHERE ord_status IN ${SOLD_STATUSES}`
  );
  const [[legacy]] = await pool.query(`SELECT COUNT(*) AS c, COALESCE(SUM(purc_total), 0) AS total FROM purchases`);

  return {
    total_users: totalUsers,
    active_products: activeProducts,
    total_purchases: Number(orders.c) + Number(legacy.c),
    total_conversations: totalConversations,
    total_messages: totalMessages,
    // Valor de los productos vendidos (sin envío).
    total_sales: parseFloat(orders.total || 0) + parseFloat(legacy.total || 0),
  };
}

async function sellerRatingAverage(sellerId) {
  const { average } = await ratingModel.sellerAverage(sellerId);
  return average;
}

async function purchasesCountForBuyer(buyerId) {
  const [[orders]] = await pool.query(
    `SELECT COUNT(*) AS c FROM orders WHERE ord_buyer_id = ? AND ord_status IN ${SOLD_STATUSES}`,
    [buyerId]
  );
  const [[legacy]] = await pool.query(`SELECT COUNT(*) AS c FROM purchases WHERE purc_buyer_id = ?`, [buyerId]);
  return Number(orders.c) + Number(legacy.c);
}

async function totalSoldBySeller(sellerId) {
  const [[orders]] = await pool.query(
    `SELECT COALESCE(SUM(oi.oit_unit_price * oi.oit_quantity), 0) AS total
     FROM order_items oi JOIN orders o ON o.ord_id = oi.oit_order_id
     WHERE oi.oit_seller_id = ? AND o.ord_status IN ${SOLD_STATUSES}`,
    [sellerId]
  );
  const [[legacy]] = await pool.query(
    `SELECT COALESCE(SUM(puri_unit_price * puri_quantity), 0) AS total FROM purchase_items WHERE puri_seller_id = ?`,
    [sellerId]
  );
  return parseFloat(orders.total || 0) + parseFloat(legacy.total || 0);
}

module.exports = { adminOverview, sellerRatingAverage, purchasesCountForBuyer, totalSoldBySeller };
