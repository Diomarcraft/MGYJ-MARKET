const pool = require("../config/database");
const { categoryCodeToSlug } = require("../utils/categories");

const MAX_CATEGORIAS = 6;

const toItem = (r) => ({ id: String(r.id), code: categoryCodeToSlug(r.code), name: r.name });

// Las que el vendedor eligió en su perfil.
async function listChosen(userId) {
  const [rows] = await pool.query(
    `SELECT c.cate_id AS id, c.cate_code AS code, c.cate_name AS name
     FROM seller_categories s JOIN categories c ON c.cate_id = s.seca_cate_id
     WHERE s.seca_user_id = ? AND c.cate_is_active = 1
     ORDER BY c.cate_name`,
    [userId]
  );
  return rows.map(toItem);
}

// Las de sus productos publicados (no eliminados), de la más usada a la menos.
async function listFromProducts(userId) {
  const [rows] = await pool.query(
    `SELECT c.cate_id AS id, c.cate_code AS code, c.cate_name AS name, COUNT(*) AS total
     FROM products p JOIN categories c ON c.cate_id = p.prod_cate_id
     WHERE p.prod_seller_id = ? AND p.prod_deleted_at IS NULL AND c.cate_is_active = 1
     GROUP BY c.cate_id, c.cate_code, c.cate_name
     ORDER BY total DESC, c.cate_name
     LIMIT ?`,
    [userId, MAX_CATEGORIAS]
  );
  return rows.map(toItem);
}

// Lo que se muestra en el perfil público: las elegidas o, si no eligió
// ninguna, las de sus productos.
async function forProfile(userId) {
  const elegidas = await listChosen(userId);
  if (elegidas.length) return { categorias: elegidas, origen: "vendedor" };
  return { categorias: await listFromProducts(userId), origen: "productos" };
}

// Reemplaza las elegidas. Una lista vacía vuelve a las automáticas.
async function replaceChosen(userId, ids) {
  const limpios = [...new Set((Array.isArray(ids) ? ids : []).map((x) => Number(x)))].filter((n) => Number.isInteger(n) && n > 0);
  if (limpios.length > MAX_CATEGORIAS) {
    const err = new Error(`Puedes elegir máximo ${MAX_CATEGORIAS} categorías.`);
    err.status = 400;
    throw err;
  }
  if (limpios.length) {
    const [validas] = await pool.query("SELECT cate_id FROM categories WHERE cate_is_active = 1 AND cate_id IN (?)", [limpios]);
    if (validas.length !== limpios.length) {
      const err = new Error("Alguna categoría no existe.");
      err.status = 400;
      throw err;
    }
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM seller_categories WHERE seca_user_id = ?", [userId]);
    if (limpios.length) {
      await conn.query("INSERT INTO seller_categories (seca_user_id, seca_cate_id) VALUES ?", [limpios.map((id) => [userId, id])]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = { MAX_CATEGORIAS, listChosen, listFromProducts, forProfile, replaceChosen };
