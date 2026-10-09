const router = require("express").Router();
const pool = require("../config/database");
const { requireAuth } = require("../middlewares/auth.middleware");
const { asyncHandler } = require("../middlewares/error.middleware");
const notificationModel = require("../models/notification.model");

// ============================================================
// Preguntas públicas de un producto. Cualquiera las lee; quien tenga
// sesión pregunta; el vendedor (o un admin) responde una vez y la
// respuesta queda visible para todos. No se aceptan teléfonos ni
// correos: los datos de contacto se comparten por el chat, dentro de la
// plataforma (así la compra queda protegida).
// ============================================================

const MAX_OPEN_PER_USER = 5;

function contactProblem(text) {
  const t = String(text);
  if (/[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(t)) return "Por seguridad, no escribas correos aquí. Si necesitas hablar con el vendedor, usa el chat.";
  if ((t.replace(/[\s.()-]/g, "").match(/\d{7,}/) || []).length) return "Por seguridad, no escribas teléfonos aquí. Si necesitas hablar con el vendedor, usa el chat.";
  if (/(wa\.me|whatsapp\.com|t\.me\/|instagram\.com|facebook\.com)/i.test(t)) return "Por seguridad, no compartas enlaces de contacto. Usa el chat de MGYJ MARKET.";
  return null;
}

function cleanText(raw, { min, max, field }) {
  const t = String(raw || "").trim().replace(/\s+/g, " ");
  if (t.length < min) return { error: `Escribe ${field} (mínimo ${min} caracteres).` };
  if (t.length > max) return { error: `${field[0].toUpperCase()}${field.slice(1)} admite máximo ${max} caracteres.` };
  const c = contactProblem(t);
  return c ? { error: c } : { text: t };
}

const toQuestion = (r) => ({
  id: Number(r.pq_id),
  question: r.pq_question,
  answer: r.pq_answer,
  askedBy: `${r.first_name || "Usuario"}${r.last_name ? ` ${String(r.last_name).charAt(0)}.` : ""}`,
  askedById: String(r.pq_user_id),
  createdAt: r.pq_created_at,
  answeredAt: r.pq_answered_at,
});

async function productOwner(productId) {
  const [[p]] = await pool.query(
    `SELECT prod_id, prod_name, prod_seller_id, prod_is_active, prod_deleted_at FROM products WHERE prod_id = ?`,
    [productId]
  );
  return p || null;
}

// GET /api/products/:id/questions — público.
router.get("/:id(\\d+)/questions", asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT q.*, u.user_first_name AS first_name, u.user_last_name AS last_name
     FROM product_questions q JOIN users u ON u.user_id = q.pq_user_id
     WHERE q.pq_prod_id = ? AND q.pq_is_hidden = 0
     ORDER BY (q.pq_answer IS NULL) ASC, q.pq_id DESC LIMIT 100`,
    [req.params.id]
  );
  res.json({ questions: rows.map(toQuestion) });
}));

// POST /api/products/:id/questions { question }
router.post("/:id(\\d+)/questions", requireAuth, asyncHandler(async (req, res) => {
  const p = await productOwner(req.params.id);
  if (!p || !p.prod_is_active || p.prod_deleted_at) return res.status(404).json({ error: "Producto no encontrado." });
  if (String(p.prod_seller_id) === String(req.userId)) return res.status(400).json({ error: "No puedes preguntar en tu propio producto." });
  const { text, error } = cleanText(req.body?.question, { min: 5, max: 500, field: "tu pregunta" });
  if (error) return res.status(400).json({ error });
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM product_questions WHERE pq_prod_id = ? AND pq_user_id = ? AND pq_answer IS NULL AND pq_is_hidden = 0`,
    [p.prod_id, req.userId]
  );
  if (n >= MAX_OPEN_PER_USER) return res.status(429).json({ error: "Ya tienes varias preguntas sin responder en este producto. Espera la respuesta del vendedor." });
  const [r] = await pool.query(
    `INSERT INTO product_questions (pq_prod_id, pq_user_id, pq_question) VALUES (?, ?, ?)`,
    [p.prod_id, req.userId, text]
  );
  await notificationModel.create({
    userId: p.prod_seller_id,
    title: "Nueva pregunta",
    content: `Te preguntaron en "${p.prod_name}": ${text.slice(0, 120)}`,
  });
  res.status(201).json({ id: r.insertId });
}));

async function loadQuestion(id) {
  const [[q]] = await pool.query(
    `SELECT q.*, p.prod_seller_id, p.prod_name FROM product_questions q JOIN products p ON p.prod_id = q.pq_prod_id WHERE q.pq_id = ?`,
    [id]
  );
  return q || null;
}

// POST /api/products/questions/:qid/answer { answer } — vendedor o admin.
router.post("/questions/:qid(\\d+)/answer", requireAuth, asyncHandler(async (req, res) => {
  const q = await loadQuestion(req.params.qid);
  if (!q || q.pq_is_hidden) return res.status(404).json({ error: "Pregunta no encontrada." });
  if (String(q.prod_seller_id) !== String(req.userId) && req.userRole !== "admin") {
    return res.status(403).json({ error: "Solo el vendedor puede responder." });
  }
  if (q.pq_answer) return res.status(409).json({ error: "Esta pregunta ya tiene respuesta." });
  const { text, error } = cleanText(req.body?.answer, { min: 2, max: 1000, field: "la respuesta" });
  if (error) return res.status(400).json({ error });
  await pool.query(`UPDATE product_questions SET pq_answer = ?, pq_answered_at = NOW(6) WHERE pq_id = ? AND pq_answer IS NULL`, [text, q.pq_id]);
  await notificationModel.create({
    userId: q.pq_user_id,
    title: "Te respondieron",
    content: `El vendedor de "${q.prod_name}" respondió tu pregunta: ${text.slice(0, 120)}`,
  });
  res.json({ ok: true });
}));

// DELETE /api/products/questions/:qid — quien preguntó (si aún no hay
// respuesta), el vendedor del producto o un admin (la ocultan).
router.delete("/questions/:qid(\\d+)", requireAuth, asyncHandler(async (req, res) => {
  const q = await loadQuestion(req.params.qid);
  if (!q || q.pq_is_hidden) return res.status(404).json({ error: "Pregunta no encontrada." });
  const isAuthor = String(q.pq_user_id) === String(req.userId);
  const isSeller = String(q.prod_seller_id) === String(req.userId);
  if (!(isAuthor && !q.pq_answer) && !isSeller && req.userRole !== "admin") {
    return res.status(403).json({ error: "No puedes borrar esta pregunta." });
  }
  await pool.query(`UPDATE product_questions SET pq_is_hidden = 1 WHERE pq_id = ?`, [q.pq_id]);
  res.json({ ok: true });
}));

module.exports = router;
