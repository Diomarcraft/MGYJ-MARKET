const pool = require("../config/database");
const { categoryCodeToSlug } = require("../utils/categories");

async function listActive() {
  const [rows] = await pool.query(
    `SELECT cate_id AS id, cate_code AS code, cate_name AS name
     FROM categories WHERE cate_is_active = 1 ORDER BY cate_name`
  );
  // El frontend usa el campo "code" como slug de filtro (electronica, ropa...).
  return rows.map((r) => ({ id: r.id, code: categoryCodeToSlug(r.code), name: r.name }));
}

async function findIdBySlug(slug) {
  const rows = await listActive();
  const found = rows.find((c) => c.code === slug);
  return found ? found.id : null;
}

module.exports = { listActive, findIdBySlug };
