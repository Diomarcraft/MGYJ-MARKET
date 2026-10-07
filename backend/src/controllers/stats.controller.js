const { asyncHandler } = require("../middlewares/error.middleware");
const productModel = require("../models/product.model");
const messageModel = require("../models/message.model");
const conversationModel = require("../models/conversation.model");
const statsModel = require("../models/stats.model");

// Igual forma que MisEstadisticas.tsx espera de Supabase.
const mine = asyncHandler(async (req, res) => {
  const userId = req.userId;

  const [
    productos_publicados,
    productos_activos,
    topProductos,
    total_vistas,
    compras_realizadas,
    total_vendido,
    mensajes_enviados,
    conversaciones,
    calificacion_promedio,
  ] = await Promise.all([
    productModel.countBySeller(userId, false),
    productModel.countBySeller(userId, true),
    productModel.topBySeller(userId, 5),
    productModel.totalViewsBySeller(userId),
    statsModel.purchasesCountForBuyer(userId),
    statsModel.totalSoldBySeller(userId),
    messageModel.countBySender(userId),
    conversationModel.countForUser(userId),
    statsModel.sellerRatingAverage(userId),
  ]);

  res.json({
    stats: {
      productos_publicados, productos_activos,
      total_vistas: Number(total_vistas) || 0,
      compras_realizadas, mensajes_enviados, conversaciones,
      calificacion_promedio, total_vendido,
    },
    topProductos,
  });
});

module.exports = { mine };
