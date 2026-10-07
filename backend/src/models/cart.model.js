const pool = require("../config/database");
const { firstImage } = require("./product.model");

async function getOrCreateCartId(userId) {
  const [rows] = await pool.query(`SELECT cart_id FROM carts WHERE cart_user_id = ? LIMIT 1`, [userId]);
  if (rows.length > 0) return rows[0].cart_id;
  const [result] = await pool.query(`INSERT INTO carts (cart_user_id) VALUES (?)`, [userId]);
  return result.insertId;
}

async function getItems(userId) {
  const cartId = await getOrCreateCartId(userId);
  const [rows] = await pool.query(
    `SELECT ci.cari_prod_id AS id, ci.cari_quantity AS quantity, ci.cari_unit_price AS unit_price,
            p.prod_name AS name, p.prod_images AS images_json, p.prod_price AS price,
            p.prod_seller_id AS seller_id, p.prod_stock AS stock,
            p.prod_is_active AS is_active, p.prod_deleted_at AS deleted_at,
            u.user_first_name AS seller_first_name, u.user_last_name AS seller_last_name,
            u.user_is_company AS seller_is_company, u.user_company_name AS seller_company_name
     FROM cart_items ci
     JOIN products p ON p.prod_id = ci.cari_prod_id
     JOIN users u ON u.user_id = p.prod_seller_id
     WHERE ci.cari_cart_id = ?`,
    [cartId]
  );
  return rows.map((r) => {
    const sellerName = r.seller_is_company && r.seller_company_name
      ? r.seller_company_name
      : `${r.seller_first_name} ${r.seller_last_name}`.trim();
    return {
      id: r.id,
      name: r.name,
      // Precio vigente del producto (no el que haya guardado el navegador).
      price: parseFloat(r.price || 0),
      image: firstImage(r.images_json),
      seller: sellerName,
      sellerId: r.seller_id,
      quantity: r.quantity,
      stock: Number(r.stock || 0),
      available: !!r.is_active && !r.deleted_at,
    };
  });
}

class CartError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

// Agrega o cambia la cantidad de un producto en el carrito. Precio,
// disponibilidad y stock se leen de la base (no del navegador).
async function upsertItem(userId, { productId, quantity }) {
  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty < 1) throw new CartError("Cantidad inválida.", 400);

  const [[p]] = await pool.query(
    `SELECT prod_name, prod_price, prod_stock, prod_seller_id, prod_is_active, prod_deleted_at
     FROM products WHERE prod_id = ?`,
    [productId]
  );
  if (!p || !p.prod_is_active || p.prod_deleted_at) throw new CartError("Este producto ya no está disponible.", 404);
  if (String(p.prod_seller_id) === String(userId)) throw new CartError("No puedes comprar tu propio producto.");
  const stock = Number(p.prod_stock || 0);
  if (stock <= 0) throw new CartError(`"${p.prod_name}" está agotado.`);
  if (qty > stock) throw new CartError(`Solo hay ${stock} unidad(es) disponibles de "${p.prod_name}".`);

  const cartId = await getOrCreateCartId(userId);
  await pool.query(
    `INSERT INTO cart_items (cari_cart_id, cari_prod_id, cari_quantity, cari_unit_price)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE cari_quantity = VALUES(cari_quantity), cari_unit_price = VALUES(cari_unit_price)`,
    [cartId, productId, qty, p.prod_price]
  );
}

async function removeItem(userId, productId) {
  const cartId = await getOrCreateCartId(userId);
  await pool.query(`DELETE FROM cart_items WHERE cari_cart_id = ? AND cari_prod_id = ?`, [cartId, productId]);
}

async function clear(userId) {
  const cartId = await getOrCreateCartId(userId);
  await pool.query(`DELETE FROM cart_items WHERE cari_cart_id = ?`, [cartId]);
}

module.exports = { getItems, upsertItem, removeItem, clear, CartError };
