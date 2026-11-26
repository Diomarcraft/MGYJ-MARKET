const router = require("express").Router();
const { requireAuth } = require("../middlewares/auth.middleware");
const { asyncHandler } = require("../middlewares/error.middleware");
const { aiLimiter } = require("../middlewares/rateLimit.middleware");
const ai = require("../services/ai.service");

// Funciones con IA (ver services/ai.service.js). Solo con sesión.
router.use(requireAuth);

// ¿Está activada? El frontend muestra los botones de IA solo si lo está.
router.get("/status", (req, res) => res.json({ enabled: ai.isEnabled() }));

// Sugerir nombre, descripción, categoría y especificaciones de un producto.
router.post("/product-listing", aiLimiter, asyncHandler(async (req, res) => {
  const { name, notes, category, images } = req.body || {};
  res.json({ suggestion: await ai.suggestListing(req.userId, { name, notes, category, images }) });
}));

module.exports = router;
