const router = require("express").Router();
const ctrl = require("../controllers/auth.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const limits = require("../middlewares/rateLimit.middleware");

router.post("/register", limits.registerLimiter, ctrl.register);
router.post("/login", limits.loginLimiter, ctrl.login);
router.post("/forgot-password", limits.passwordRecoveryLimiter, ctrl.forgotPassword);
router.post("/reset-password/validate", limits.resetTokenCheckLimiter, ctrl.validateResetToken);
router.post("/reset-password", limits.passwordChangeLimiter, ctrl.resetPassword);

router.get("/me", requireAuth, ctrl.me);
router.patch("/me", requireAuth, ctrl.updateMe);
// Ambos limitados (10 intentos cada 15 min por IP): no sirven para adivinar la contraseña.
router.post("/verify-password", limits.passwordChangeLimiter, requireAuth, ctrl.verifyPassword);
router.post("/change-password", limits.passwordChangeLimiter, requireAuth, ctrl.changePassword);
router.post("/delete-account", requireAuth, ctrl.deleteAccount);

module.exports = router;
