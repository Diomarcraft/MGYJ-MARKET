const { asyncHandler } = require("../middlewares/error.middleware");
const cartModel = require("../models/cart.model");

const list = asyncHandler(async (req, res) => {
  const items = await cartModel.getItems(req.userId);
  res.json({ items });
});

const upsertItem = asyncHandler(async (req, res) => {
  const { productId, variantId, quantity } = req.body;
  await cartModel.upsertItem(req.userId, { productId, variantId: Number(variantId) || 0, quantity });
  const items = await cartModel.getItems(req.userId);
  res.json({ items });
});

const removeItem = asyncHandler(async (req, res) => {
  await cartModel.removeItem(req.userId, req.params.productId, req.query.variant);
  const items = await cartModel.getItems(req.userId);
  res.json({ items });
});

const clear = asyncHandler(async (req, res) => {
  await cartModel.clear(req.userId);
  res.json({ items: [] });
});

module.exports = { list, upsertItem, removeItem, clear };
