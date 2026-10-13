const router = require("express").Router();
const ctrl = require("../controllers/admin.controller");
const { requireAuth, requireRole } = require("../middlewares/auth.middleware");
const { asyncHandler } = require("../middlewares/error.middleware");

router.use(requireAuth, requireRole("admin"), require("../controllers/twoFactor.controller").requireAdmin2fa);
// Cada cambio hecho desde el panel queda en el registro de auditoría.
const audit = require("../services/audit.service");
router.use(audit.auditAdmin);
// Todas las ventas de la plataforma en CSV (contabilidad / DIAN).
router.get("/sales/export.csv", asyncHandler(async (req, res) => {
  const exp = require("../services/export.service");
  const filtros = { desde: req.query.desde, hasta: req.query.hasta };
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${exp.nombreArchivo("ventas-mgyj", filtros)}"`,
    "Cache-Control": "no-store",
  });
  // Descarga con datos personales de compradores y vendedores: queda registrada.
  await audit.registrar({ adminId: req.userId, accion: "Exportar ventas (CSV)", detalles: { desde: filtros.desde || null, hasta: filtros.hasta || null }, ip: req.ip });
  res.send(await exp.csvAdmin(filtros));
}));
router.get("/audit", asyncHandler(async (req, res) => {
  res.json({ entries: await audit.listar({ limit: req.query.limit, before: req.query.before }) });
}));
router.get("/overview", ctrl.overview);
router.patch("/users/:id/active", ctrl.setUserActive);
router.patch("/users/:id/role", ctrl.setUserRole);
router.delete("/products/:id", ctrl.deleteProduct);
router.get("/finance", ctrl.finance);
router.get("/withdrawals", ctrl.listWithdrawals);
router.get("/withdrawals/:id(\\d+)/destination", ctrl.withdrawalDestination);
router.patch("/withdrawals/:id", ctrl.resolveWithdrawal);
router.get("/settings", ctrl.getSettings);
router.put("/settings/commission", ctrl.setCommission);
router.get("/webhook-events", ctrl.listWebhookEvents);
router.patch("/orders/:id/delivered", ctrl.markOrderDelivered);
router.get("/claims", ctrl.listClaims);
router.patch("/claims/:id", ctrl.resolveClaim);
router.get("/reviews", ctrl.listReviews);
router.delete("/reviews/:id", ctrl.deleteReview);

// Cupones de descuento (coupon.service.js).
const couponService = require("../services/coupon.service");
router.get("/coupons", asyncHandler(async (req, res) => res.json({ coupons: await couponService.list() })));
router.post("/coupons", asyncHandler(async (req, res) => res.status(201).json({ id: await couponService.create(req.body || {}, req.userId) })));
router.patch("/coupons/:id(\\d+)", asyncHandler(async (req, res) => {
  await couponService.setActive(req.params.id, !!req.body?.active);
  res.json({ ok: true });
}));

// Devoluciones de pedidos cancelados por el comprador (cancel.service.js).
router.get("/refunds", asyncHandler(async (req, res) => {
  res.json({ refunds: await require("../services/cancel.service").listRefunds(req.query.status || "PENDING") });
}));
router.patch("/refunds/:id(\\d+)", asyncHandler(async (req, res) => {
  const row = await require("../services/cancel.service").resolveRefund(req.params.id, req.userId, req.body?.reference);
  const buyer = await require("../models/user.model").findById(row.oref_buyer_id);
  await require("../models/notification.model").create({
    userId: row.oref_buyer_id,
    title: "Devolución realizada",
    content: `Ya te devolvimos $${Number(row.oref_amount).toLocaleString("es-CO")} COP del pedido #${row.oref_order_id}. Comprobante: ${row.oref_reference}.`,
  });
  if (buyer) await require("../services/emails.service").refundDone({ to: buyer.email, name: buyer.first_name, orderId: row.oref_order_id, amount: Number(row.oref_amount), reference: row.oref_reference });
  res.json({ ok: true });
}));

// Verificación de identidad de vendedores (ver verification.service.js).
const verification = require("../services/verification.service");
router.get("/verifications", asyncHandler(async (req, res) => {
  res.json({ verifications: await verification.listForAdmin(req.query.status || "PENDING") });
}));
// Las fotos se descifran solo para el admin; nunca quedan en caché.
router.get("/verifications/:id(\\d+)/files/:kind(front|back|rut)", asyncHandler(async (req, res) => {
  const f = await verification.file(req.params.id, req.params.kind);
  if (!f) return res.status(404).json({ error: "Archivo no disponible." });
  res.set({ "Content-Type": f.type, "Cache-Control": "no-store", "Content-Disposition": "inline" });
  res.send(f.data);
}));
router.patch("/verifications/:id(\\d+)", asyncHandler(async (req, res) => {
  const v = await verification.review(req.params.id, req.userId, req.body || {});
  const approved = v.status === "APPROVED";
  await require("../models/notification.model").create({
    userId: v.userId,
    title: approved ? "Identidad verificada" : "Verificación rechazada",
    content: approved ? "Ya puedes retirar el dinero de tus ventas." : `Motivo: ${v.reviewNote}. Vuelve a enviar tus documentos desde tu billetera.`,
  });
  const user = await require("../models/user.model").findById(v.userId);
  if (user) await require("../services/emails.service").verificationResult({ to: user.email, name: user.first_name, approved, note: v.reviewNote });
  res.json({ verification: v });
}));

module.exports = router;
