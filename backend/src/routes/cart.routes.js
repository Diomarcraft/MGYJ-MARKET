const router = require("express").Router();
const ctrl = require("../controllers/cart.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.use(requireAuth);
router.get("/", ctrl.list);
router.put("/items", ctrl.upsertItem);
router.delete("/items/:productId", ctrl.removeItem);
router.delete("/", ctrl.clear);

module.exports = router;
