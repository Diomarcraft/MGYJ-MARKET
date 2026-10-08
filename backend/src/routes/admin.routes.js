const router = require("express").Router();
const ctrl = require("../controllers/admin.controller");
const { requireAuth, requireRole } = require("../middlewares/auth.middleware");

router.use(requireAuth, requireRole("admin"), require("../controllers/twoFactor.controller").requireAdmin2fa);
router.get("/overview", ctrl.overview);
router.patch("/users/:id/active", ctrl.setUserActive);
router.patch("/users/:id/role", ctrl.setUserRole);
router.delete("/products/:id", ctrl.deleteProduct);
router.get("/finance", ctrl.finance);
router.get("/withdrawals", ctrl.listWithdrawals);
router.patch("/withdrawals/:id", ctrl.resolveWithdrawal);
router.get("/settings", ctrl.getSettings);
router.put("/settings/commission", ctrl.setCommission);
router.get("/webhook-events", ctrl.listWebhookEvents);
router.patch("/orders/:id/delivered", ctrl.markOrderDelivered);
router.get("/claims", ctrl.listClaims);
router.patch("/claims/:id", ctrl.resolveClaim);
router.get("/reviews", ctrl.listReviews);
router.delete("/reviews/:id", ctrl.deleteReview);

module.exports = router;
