const router = require("express").Router();
const pool = require("../config/database");
const { asyncHandler } = require("../middlewares/error.middleware");
const { requireAuth } = require("../middlewares/auth.middleware");
const productModel = require("../models/product.model");

// Favoritos del usuario ("guardar para después"). Solo con sesión.
router.use(requireAuth);

// GET /api/favorites/ids — para pintar los corazones en el catálogo.
router.get("/ids", asyncHandler(async (req, res) => {
  const [rows] = await pool.query(`SELECT fav_prod_id AS id FROM user_favorites WHERE fav_user_id = ?`, [req.userId]);
  res.json({ ids: rows.map((r) => Number(r.id)) });
}));

// GET /api/favorites — los productos guardados (sin los eliminados).
router.get("/", asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT f.fav_prod_id AS id FROM user_favorites f JOIN products p ON p.prod_id = f.fav_prod_id
     WHERE f.fav_user_id = ? AND p.prod_deleted_at IS NULL ORDER BY f.fav_created_at DESC LIMIT 200`,
    [req.userId]
  );
  res.json({ products: await productModel.findManyByIds(rows.map((r) => r.id)) });
}));

// PUT /api/favorites/:productId — guardar (idempotente).
router.put("/:productId(\\d+)", asyncHandler(async (req, res) => {
  const owner = await productModel.getOwner(req.params.productId);
  if (!owner || owner.deleted) return res.status(404).json({ error: "Producto no encontrado." });
  await pool.query(`INSERT IGNORE INTO user_favorites (fav_user_id, fav_prod_id) VALUES (?, ?)`, [req.userId, req.params.productId]);
  res.json({ ok: true });
}));

// DELETE /api/favorites/:productId — quitar.
router.delete("/:productId(\\d+)", asyncHandler(async (req, res) => {
  await pool.query(`DELETE FROM user_favorites WHERE fav_user_id = ? AND fav_prod_id = ?`, [req.userId, req.params.productId]);
  res.json({ ok: true });
}));

module.exports = router;
