const router = require("express").Router();
const ctrl = require("../controllers/wallet.controller");
const { requireAuth, requireRole } = require("../middlewares/auth.middleware");

// Wompi "Pagos a terceros" llama a esto directamente (sin usuario):
// la autenticidad se comprueba con la firma del evento.
router.post("/payouts/webhook", ctrl.payoutsWebhook);

// Todo lo demás: solo el dueño de la billetera (vendedor o admin).
// Ningún endpoint permite escribir saldos: solo leerlos o pedir retiros.
router.use(requireAuth, requireRole("vendedor", "admin"));
router.get("/summary", ctrl.getSummary);
router.get("/movements", ctrl.getMovements);
router.get("/sales", ctrl.getSales);
router.get("/payout-account", ctrl.getPayoutAccount);
router.put("/payout-account", ctrl.savePayoutAccount);
router.get("/withdrawals", ctrl.listWithdrawals);
router.post("/withdrawals", ctrl.requestWithdrawal);
router.get("/withdrawals/:id", ctrl.getWithdrawal);

module.exports = router;
