const { asyncHandler } = require("../middlewares/error.middleware");
const notificationModel = require("../models/notification.model");

const list = asyncHandler(async (req, res) => {
  const notifications = await notificationModel.listForUser(req.userId);
  res.json({ notifications });
});

// Sondeo liviano para el sistema de toasts (reemplaza el canal
// realtime de Supabase). El frontend guarda el último id visto y
// pregunta solo por lo nuevo cada pocos segundos.
const poll = asyncHandler(async (req, res) => {
  const since = Number(req.query.since) || 0;
  const notifications = await notificationModel.listNewerThan(req.userId, since);
  res.json({ notifications });
});

const unreadCount = asyncHandler(async (req, res) => {
  const count = await notificationModel.countUnread(req.userId);
  res.json({ count });
});

const remove = asyncHandler(async (req, res) => {
  await notificationModel.remove(req.params.id, req.userId);
  res.json({ ok: true });
});

const markRead = asyncHandler(async (req, res) => {
  await notificationModel.markRead(req.params.id, req.userId);
  res.json({ ok: true });
});

const markAllRead = asyncHandler(async (req, res) => {
  await notificationModel.markAllRead(req.userId);
  res.json({ ok: true });
});

module.exports = { list, poll, unreadCount, remove, markRead, markAllRead };
