const { asyncHandler } = require("../middlewares/error.middleware");
const conversationModel = require("../models/conversation.model");
const messageModel = require("../models/message.model");
const notificationModel = require("../models/notification.model");
const userModel = require("../models/user.model");
const productModel = require("../models/product.model");
const imageStore = require("../utils/imageStore");
const realtime = require("../services/realtime.service");

const MAX_TEXT = 2000;        // caracteres de un mensaje de texto
const MAX_FILE_CHARS = 60000; // adjunto "__FILE__:" (la columna es TEXT, unos 64 KB)

const list = asyncHandler(async (req, res) => {
  const conversations = await conversationModel.listForUser(req.userId);
  res.json({ conversations });
});

// Busca (o crea) la conversación con el vendedor de un producto y,
// si es nueva, envía el primer mensaje + notificación — igual que
// hacía Mensajes.tsx directamente contra Supabase.
const unreadCount = asyncHandler(async (req, res) => {
  const count = await conversationModel.countUnreadMessages(req.userId);
  res.json({ count });
});

const startFromProduct = asyncHandler(async (req, res) => {
  // El vendedor, el nombre y el precio salen del producto en la base de
  // datos (el navegador solo manda el id; ya no conoce correos ajenos).
  const { productId } = req.body || {};
  const product = productId ? await productModel.findById(productId) : null;
  if (!product || product.estado === "eliminado") return res.status(404).json({ error: "Producto no encontrado." });
  const productName = product.name;
  const price = product.price;

  const seller = await userModel.findById(product.sellerId);
  if (!seller || !seller.is_active || String(seller.id) === String(req.userId)) {
    return res.status(400).json({ error: "No es posible iniciar esta conversación." });
  }

  let convId = await conversationModel.findByParticipants(req.userId, seller.id);
  let isNew = false;
  if (!convId) {
    convId = await conversationModel.create(req.userId, seller.id);
    isNew = true;
  }

  if (isNew && productName) {
    const priceTxt = price ? `$${Number(price).toLocaleString("es-CO")} COP` : "";
    const requester = await userModel.findById(req.userId);
    await messageModel.create({
      convId, senderId: req.userId,
      content: `Hola, estoy interesado/a en: "${productName}"${priceTxt ? ` por ${priceTxt}` : ""}. ¿Sigue disponible?`,
    });
    await notificationModel.create({
      userId: seller.id, title: "Nuevo mensaje",
      content: `${userModel.rowToUser(requester).nombre} pregunta por: ${productName}`,
    });
  }

  res.json({ conversationId: convId });
});

const messages = asyncHandler(async (req, res) => {
  const convId = req.params.id;
  if (!(await conversationModel.isParticipant(convId, req.userId))) {
    return res.status(403).json({ error: "No perteneces a esta conversación." });
  }
  // Los últimos 100 por defecto; ?before=<id> trae los anteriores.
  const { messages: list, hasMore } = await messageModel.listByConversation(convId, { before: req.query.before, limit: req.query.limit });
  await messageModel.markRead(convId, req.userId);
  res.json({ messages: list, hasMore });
});

const sendMessage = asyncHandler(async (req, res) => {
  const convId = req.params.id;
  const raw = req.body?.content;
  if (typeof raw !== "string" || !raw.trim()) return res.status(400).json({ error: "El mensaje no puede estar vacío." });
  if (!(await conversationModel.isParticipant(convId, req.userId))) {
    return res.status(403).json({ error: "No perteneces a esta conversación." });
  }

  // Foto: se guarda como archivo (máx. 5 MB) y en la base queda la ruta.
  // Otro adjunto o texto: con límite de tamaño.
  let content = raw;
  if (raw.startsWith("data:image/")) {
    content = imageStore.storeSingle(raw, "chat");
  } else if (raw.startsWith("data:")) {
    return res.status(400).json({ error: "Tipo de archivo no permitido." });
  } else if (raw.startsWith("__FILE__:")) {
    if (raw.length > MAX_FILE_CHARS) {
      return res.status(400).json({ error: "El archivo es muy grande para el chat (máximo unos 40 KB). Las fotos sí pueden pesar hasta 5 MB." });
    }
  } else if (raw.length > MAX_TEXT) {
    return res.status(400).json({ error: `El mensaje admite máximo ${MAX_TEXT} caracteres.` });
  }

  let created;
  try {
    created = await messageModel.create({ convId, senderId: req.userId, content });
  } catch (err) {
    imageStore.deleteStored(content);
    throw err;
  }
  await conversationModel.touch(convId);

  const otherId = await conversationModel.otherParticipant(convId, req.userId);
  if (otherId) {
    realtime.publish(otherId, "message", { conversationId: Number(convId) });
    const sender = userModel.rowToUser(req.userRow);
    const preview = messageModel.isImageContent(content) ? "[Imagen]" : content.startsWith("__FILE__:") ? "[Archivo]" : content.slice(0, 60);
    await notificationModel.create({ userId: otherId, title: "Nuevo mensaje", content: `${sender.nombre}: ${preview}` });
  }

  res.status(201).json({ message: { ...created, content } });
});

module.exports = { list, unreadCount, startFromProduct, messages, sendMessage };
