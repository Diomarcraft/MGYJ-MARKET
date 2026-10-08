const router = require("express").Router();
const { requireAuth } = require("../middlewares/auth.middleware");
const realtime = require("../services/realtime.service");

// 1) Con el token de sesión se pide un ticket de un solo uso.
router.post("/ticket", requireAuth, (req, res) => {
  res.json({ ticket: realtime.issueTicket(req.userId, req.userRow.token_version) });
});

// 2) Con el ticket se abre el canal de eventos (EventSource).
router.get("/stream", (req, res) => {
  const t = realtime.consumeTicket(req.query.ticket);
  if (!t) return res.status(401).json({ error: "Ticket inválido o vencido." });
  realtime.open(req, res, t);
});

module.exports = router;
