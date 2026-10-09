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
    `SELECT ci.cari_prod_id AS id, ci.cari_variant_id AS variant_id, ci.cari_quantity AS quantity, ci.cari_unit_price AS unit_price,
            pv.pvar_value1 AS v1, pv.pvar_value2 AS v2, pv.pvar_stock AS variant_stock, pv.pvar_is_active AS variant_active,
            p.prod_variant_label1 AS l1, p.prod_variant_label2 AS l2,
            p.prod_name AS name, p.prod_images AS images_json, p.prod_price AS price,
            p.prod_seller_id AS seller_id, p.prod_stock AS stock,
            p.prod_is_active AS is_active, p.prod_deleted_at AS deleted_at,
            u.user_first_name AS seller_first_name, u.user_last_name AS seller_last_name,
            u.user_is_company AS seller_is_company, u.user_company_name AS seller_company_name
     FROM cart_items ci
     JOIN products p ON p.prod_id = ci.cari_prod_id
     JOIN users u ON u.user_id = p.prod_seller_id
     LEFT JOIN product_variants pv ON pv.pvar_id = ci.cari_variant_id AND pv.pvar_prod_id = ci.cari_prod_id
     WHERE ci.cari_cart_id = ?`,
    [cartId]
  );
  return rows.map((r) => {
    const sellerName = r.seller_is_company && r.seller_company_name
      ? r.seller_company_name
      : `${r.seller_first_name} ${r.seller_last_name}`.trim();
    const variantId = Number(r.variant_id || 0);
    return {
      id: r.id,
      variantId,
      // "Talla: M · Color: Rojo" (vacío si el producto no tiene variantes).
      variantLabel: variantId ? [r.l1 && `${r.l1}: ${r.v1}`, r.l2 && r.v2 && `${r.l2}: ${r.v2}`].filter(Boolean).join(" · ") : "",
      name: r.name,
      // Precio vigente del producto (no el que haya guardado el navegador).
      price: parseFloat(r.price || 0),
      image: firstImage(r.images_json),
      seller: sellerName,
      sellerId: r.seller_id,
      quantity: r.quantity,
      stock: variantId ? Number(r.variant_stock || 0) : Number(r.stock || 0),
      // Si el producto pasó a tener variantes, la línea sin variante ya no sirve.
      available: !!r.is_active && !r.deleted_at && (variantId ? !!r.variant_active : !r.l1),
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
async function upsertItem(userId, { productId, variantId = 0, quantity }) {
  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty < 1) throw new CartError("Cantidad inválida.", 400);

  const [[p]] = await pool.query(
    `SELECT prod_name, prod_price, prod_stock, prod_seller_id, prod_is_active, prod_deleted_at
     FROM products WHERE prod_id = ?`,
    [productId]
  );
  if (!p || !p.prod_is_active || p.prod_deleted_at) throw new CartError("Este producto ya no está disponible.", 404);
  if (String(p.prod_seller_id) === String(userId)) throw new CartError("No puedes comprar tu propio producto.");
  // Talla/color…: la variante debe existir y tener unidades.
  const variant = await require("../services/variants.service").resolve(productId, variantId);
  const name = variant ? `${p.prod_name} (${variant.label})` : p.prod_name;
  const stock = variant ? variant.stock : Number(p.prod_stock || 0);
  if (stock <= 0) throw new CartError(`"${name}" está agotado.`);
  if (qty > stock) throw new CartError(`Solo hay ${stock} unidad(es) disponibles de "${name}".`);

  const cartId = await getOrCreateCartId(userId);
  await pool.query(
    `INSERT INTO cart_items (cari_cart_id, cari_prod_id, cari_variant_id, cari_quantity, cari_unit_price)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE cari_quantity = VALUES(cari_quantity), cari_unit_price = VALUES(cari_unit_price)`,
    [cartId, productId, variant ? variant.id : 0, qty, p.prod_price]
  );
}

async function removeItem(userId, productId, variantId = null) {
  const cartId = await getOrCreateCartId(userId);
  // Sin variantId se quitan todas las líneas de ese producto.
  if (variantId === null || variantId === undefined || variantId === "") {
    await pool.query(`DELETE FROM cart_items WHERE cari_cart_id = ? AND cari_prod_id = ?`, [cartId, productId]);
  } else {
    await pool.query(`DELETE FROM cart_items WHERE cari_cart_id = ? AND cari_prod_id = ? AND cari_variant_id = ?`, [cartId, productId, Number(variantId) || 0]);
  }
}

async function clear(userId) {
  const cartId = await getOrCreateCartId(userId);
  await pool.query(`DELETE FROM cart_items WHERE cari_cart_id = ?`, [cartId]);
}

module.exports = { getItems, upsertItem, removeItem, clear, CartError };
