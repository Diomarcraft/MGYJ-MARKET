const router = require("express").Router();
const { requireAuth, requireRole } = require("../middlewares/auth.middleware");
const { asyncHandler } = require("../middlewares/error.middleware");
const verification = require("../services/verification.service");
const notificationModel = require("../models/notification.model");

// Verificación de identidad del vendedor (ver verification.service.js).
router.use(requireAuth, requireRole("vendedor", "admin"));

router.get("/", asyncHandler(async (req, res) => {
  res.json(await verification.status(req.userId));
}));

router.post("/", asyncHandler(async (req, res) => {
  const v = await verification.submit(req.userId, req.body);
  await notificationModel.create({
    userId: req.userId,
    title: "Documentos recibidos",
    content: "Revisaremos tu verificación de identidad, normalmente en 1 día hábil. Te avisaremos.",
  });
  res.status(201).json({ verification: v });
}));

module.exports = router;
