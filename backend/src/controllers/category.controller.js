const { asyncHandler } = require("../middlewares/error.middleware");
const categoryModel = require("../models/category.model");

const list = asyncHandler(async (req, res) => {
  const categories = await categoryModel.listActive();
  res.json({ categories });
});

module.exports = { list };
