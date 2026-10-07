const { asyncHandler } = require("../middlewares/error.middleware");
const userModel = require("../models/user.model");

// Directorio de usuarios activos. Solo datos PÚBLICOS: correo, teléfono,
// documento, RUT, sexo y género se quedan en el servidor (el propio
// usuario los ve en /api/auth/me y el admin en /api/admin/overview).
const listActive = asyncHandler(async (req, res) => {
  const rows = await userModel.listActive();
  res.json({ users: rows.map(userModel.rowToPublicUser) });
});

module.exports = { listActive };
