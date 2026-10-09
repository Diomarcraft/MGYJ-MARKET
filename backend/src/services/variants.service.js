const pool = require("../config/database");

// ============================================================
// Variantes de producto (migración 19): hasta dos características
// (p. ej. Talla y Color) y stock por combinación. Si un producto tiene
// variantes activas, prod_stock = suma de sus stocks, y comprar exige
// elegir una (cart_items / order_items guardan cuál).
// ============================================================

const MAX_VARIANTS = 60;

class VariantError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

const clean = (s, max) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/**
 * Valida lo que envía el formulario:
 *   { label1: "Talla", label2: "Color" | "", items: [{ value1, value2, stock }] }
 * null o items vacío = el producto no usa variantes.
 */
function validate(input) {
  if (input === null || input === undefined) return null;
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) return null;
  const label1 = clean(input.label1, 30);
  const label2 = clean(input.label2, 30);
  if (!label1) throw new VariantError("Escribe el nombre de la característica (por ejemplo: Talla).");
  if (label2 && label2.toLowerCase() === label1.toLowerCase()) throw new VariantError("Las dos características deben tener nombres distintos.");
  if (items.length > MAX_VARIANTS) throw new VariantError(`Máximo ${MAX_VARIANTS} combinaciones por producto.`);
  const seen = new Set();
  const out = items.map((it, i) => {
    const value1 = clean(it.value1, 40);
    const value2 = label2 ? clean(it.value2, 40) : "";
    const stock = Number(it.stock);
    if (!value1) throw new VariantError(`Fila ${i + 1}: escribe ${label1.toLowerCase()}.`);
    if (label2 && !value2) throw new VariantError(`Fila ${i + 1}: escribe ${label2.toLowerCase()}.`);
    if (!Number.isInteger(stock) || stock < 0 || stock > 9999) throw new VariantError(`Fila ${i + 1}: el stock debe ser un número entero entre 0 y 9999.`);
    const key = `${value1.toLowerCase()}|${value2.toLowerCase()}`;
    if (seen.has(key)) throw new VariantError(`La combinación "${value1}${value2 ? ` / ${value2}` : ""}" está repetida.`);
    seen.add(key);
    return { value1, value2, stock };
  });
  return { label1, label2: label2 || null, items: out };
}

// Guarda las variantes de un producto (reemplaza el conjunto). Las que
// ya no vienen se desactivan (no se borran: pueden estar en pedidos).
async function save(productId, variants, conn = pool) {
  if (!variants) {
    await conn.query(`UPDATE product_variants SET pvar_is_active = 0 WHERE pvar_prod_id = ?`, [productId]);
    await conn.query(`UPDATE products SET prod_variant_label1 = NULL, prod_variant_label2 = NULL WHERE prod_id = ?`, [productId]);
    return;
  }
  await conn.query(`UPDATE product_variants SET pvar_is_active = 0 WHERE pvar_prod_id = ?`, [productId]);
  for (const v of variants.items) {
    await conn.query(
      `INSERT INTO product_variants (pvar_prod_id, pvar_value1, pvar_value2, pvar_stock, pvar_is_active)
       VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE pvar_stock = VALUES(pvar_stock), pvar_is_active = 1`,
      [productId, v.value1, v.value2, v.stock]
    );
  }
  const total = variants.items.reduce((s, v) => s + v.stock, 0);
  await conn.query(
    `UPDATE products SET prod_variant_label1 = ?, prod_variant_label2 = ?, prod_stock = ? WHERE prod_id = ?`,
    [variants.label1, variants.label2, total, productId]
  );
}

const label = (v, labels) => [v.value1, v.value2].filter(Boolean).join(" / ") || "";

// { [productId]: { label1, label2, items: [{ id, value1, value2, stock, label }] } }
async function forProducts(ids, db = pool) {
  const list = [...new Set((ids || []).map(Number))].filter(Boolean);
  if (!list.length) return {};
  const [prods] = await db.query(
    `SELECT prod_id, prod_variant_label1 AS l1, prod_variant_label2 AS l2 FROM products WHERE prod_id IN (?) AND prod_variant_label1 IS NOT NULL`,
    [list]
  );
  if (!prods.length) return {};
  const [rows] = await db.query(
    `SELECT pvar_id, pvar_prod_id, pvar_value1, pvar_value2, pvar_stock FROM product_variants
     WHERE pvar_prod_id IN (?) AND pvar_is_active = 1 ORDER BY pvar_id`,
    [prods.map((p) => p.prod_id)]
  );
  const out = {};
  for (const p of prods) out[p.prod_id] = { label1: p.l1, label2: p.l2 || null, items: [] };
  for (const r of rows) {
    const v = { id: Number(r.pvar_id), value1: r.pvar_value1, value2: r.pvar_value2 || "", stock: Number(r.pvar_stock) };
    out[r.pvar_prod_id]?.items.push({ ...v, label: label(v) });
  }
  for (const k of Object.keys(out)) if (!out[k].items.length) delete out[k];
  return out;
}

// Variante elegida para comprar: debe existir, estar activa y ser del producto.
async function resolve(productId, variantId, db = pool) {
  const map = await forProducts([productId], db);
  const pv = map[productId];
  if (!pv) {
    if (variantId && Number(variantId) !== 0) throw new VariantError("Este producto no tiene variantes.");
    return null;
  }
  const v = pv.items.find((x) => x.id === Number(variantId));
  if (!v) {
    const que = [pv.label1, pv.label2].filter(Boolean).join(" y ").toLowerCase();
    throw new VariantError(`Elige ${que} antes de agregar al carrito.`);
  }
  return { ...v, label: [pv.label1 && `${pv.label1}: ${v.value1}`, pv.label2 && `${pv.label2}: ${v.value2}`].filter(Boolean).join(" · ") };
}

module.exports = { validate, save, forProducts, resolve, VariantError, MAX_VARIANTS };
