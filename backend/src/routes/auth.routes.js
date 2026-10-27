const router = require("express").Router();
const ctrl = require("../controllers/auth.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const limits = require("../middlewares/rateLimit.middleware");
const twoFactor = require("../controllers/twoFactor.controller");

router.post("/register", limits.registerLimiter, ctrl.register);
router.post("/register/resend-code", limits.passwordRecoveryLimiter, ctrl.resendRegisterCode);
router.post("/login", limits.loginLimiter, ctrl.login);
router.post("/login/2fa", limits.passwordChangeLimiter, ctrl.loginSecondStep);
router.post("/forgot-password", limits.passwordRecoveryLimiter, ctrl.forgotPassword);
router.post("/reset-password/validate", limits.resetTokenCheckLimiter, ctrl.validateResetToken);
router.post("/reset-password", limits.passwordChangeLimiter, ctrl.resetPassword);

router.get("/me", requireAuth, ctrl.me);
router.patch("/me", requireAuth, ctrl.updateMe);
// Ambos limitados (10 intentos cada 15 min por IP): no sirven para adivinar la contraseña.
router.post("/verify-password", limits.passwordChangeLimiter, requireAuth, ctrl.verifyPassword);
router.post("/change-password", limits.passwordChangeLimiter, requireAuth, ctrl.changePassword);
router.post("/delete-account", requireAuth, ctrl.deleteAccount);

// Avisos por WhatsApp (whatsapp.service.js): estado y activar/desactivar.
const { asyncHandler } = require("../middlewares/error.middleware");
const whatsapp = require("../services/whatsapp.service");
router.get("/whatsapp", requireAuth, (req, res) => {
  res.json({ disponible: whatsapp.isConfigured(), activo: !!Number(req.userRow.whatsapp_opt_in || 0), celularValido: !!whatsapp.numeroWhatsapp(req.userRow.phone) });
});
router.put("/whatsapp", requireAuth, asyncHandler(async (req, res) => {
  const activo = req.body?.activo === true;
  if (activo && !whatsapp.numeroWhatsapp(req.userRow.phone)) {
    return res.status(400).json({ error: "Para recibir avisos por WhatsApp, pon en tu perfil un celular colombiano (3XX XXX XXXX)." });
  }
  await whatsapp.setOptIn(req.userId, activo);
  res.json({ activo });
}));

// Categorías del perfil de vendedor: las que eligió y las de sus productos.
const sellerCategories = require("../models/sellerCategory.model");
router.get("/categories", requireAuth, asyncHandler(async (req, res) => {
  res.json({
    elegidas: await sellerCategories.listChosen(req.userId),
    deProductos: await sellerCategories.listFromProducts(req.userId),
    maximo: sellerCategories.MAX_CATEGORIAS,
  });
}));
router.put("/categories", requireAuth, asyncHandler(async (req, res) => {
  await sellerCategories.replaceChosen(req.userId, req.body?.categorias);
  res.json({ elegidas: await sellerCategories.listChosen(req.userId) });
}));

// Verificación en dos pasos (app de autenticación).
router.get("/2fa", requireAuth, twoFactor.status);
router.post("/2fa/setup", limits.passwordChangeLimiter, requireAuth, twoFactor.setup);
router.post("/2fa/enable", limits.passwordChangeLimiter, requireAuth, twoFactor.enable);
router.post("/2fa/disable", limits.passwordChangeLimiter, requireAuth, twoFactor.disable);

module.exports = router;
