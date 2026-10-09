const router = require("express").Router();
const ctrl = require("../controllers/payment.controller");
const { requireAuth } = require("../middlewares/auth.middleware");
const { checkoutLimiter } = require("../middlewares/rateLimit.middleware");

// Wompi llama a esto directamente — no viene de un usuario logueado.
// URL a configurar en el dashboard de Wompi (Desarrolladores > URL de eventos):
//   https://TU-DOMINIO/api/payments/webhook
router.post("/webhook", ctrl.webhook);

// Config pública (llave pública, ambiente, valor de envío).
router.get("/config", ctrl.config);

router.use(requireAuth);
router.post("/checkout", checkoutLimiter, ctrl.createCheckout); // crear pago
router.post("/shipping-quote", ctrl.shippingQuote);
router.post("/coupon", ctrl.previewCoupon);                    // validar un cupón            // envío por vendedor según la ciudad
router.get("/orders", ctrl.listMyOrders);                // historial de compras del comprador
router.post("/orders/:id/confirm", ctrl.confirmOrder);   // confirmar con la API de Wompi
router.get("/orders/:id/status", ctrl.getOrderStatus);   // consultar estado del pago
router.post("/orders/:id/delivered", ctrl.confirmDelivery); // el comprador confirma la entrega
router.post("/orders/:id/cancel", ctrl.cancelOrder);         // cancelar antes del envío
router.post("/orders/:id/ratings", ctrl.rateSeller);       // calificar al vendedor
router.post("/orders/:id/claims", ctrl.openClaim);         // abrir un reclamo
router.post("/claims/:id/cancel", ctrl.cancelClaim);       // retirar el reclamo
router.get("/orders/:id", ctrl.getOrder);

module.exports = router;
