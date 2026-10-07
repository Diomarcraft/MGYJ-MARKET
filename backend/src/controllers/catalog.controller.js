const { asyncHandler } = require("../middlewares/error.middleware");
const catalogModel = require("../models/catalog.model");

const list = asyncHandler(async (req, res) => {
  const [documentTypes, sexes, genders] = await Promise.all([
    catalogModel.listDocumentTypes(),
    catalogModel.listSexes(),
    catalogModel.listGenders(),
  ]);
  res.json({
    documentTypes: documentTypes.map((r) => ({ ...r, id: String(r.id) })),
    sexes: sexes.map((r) => ({ ...r, id: String(r.id) })),
    genders: genders.map((r) => ({ ...r, id: String(r.id) })),
  });
});

module.exports = { list };
