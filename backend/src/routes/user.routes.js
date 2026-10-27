const router = require("express").Router();
const ctrl = require("../controllers/user.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.get("/", requireAuth, ctrl.listActive);

// Público: categorías que muestra el perfil de un vendedor (las que eligió
// o, si no eligió, las de sus productos).
const { asyncHandler } = require("../middlewares/error.middleware");
const sellerCategories = require("../models/sellerCategory.model");
router.get("/:id(\\d+)/categories", asyncHandler(async (req, res) => {
  res.json(await sellerCategories.forProfile(Number(req.params.id)));
}));

module.exports = router;
