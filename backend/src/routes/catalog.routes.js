const router = require("express").Router();
const ctrl = require("../controllers/catalog.controller");

// Público: el formulario de registro lo necesita antes de iniciar sesión.
router.get("/", ctrl.list);

// Departamentos y municipios de Colombia (DIVIPOLA del DANE), para las
// listas del registro, el perfil y el pago. Cambia muy poco: caché 1 día.
router.get("/colombia", (req, res) => {
  res.set("Cache-Control", "public, max-age=86400");
  res.json(require("../utils/colombia").data);
});

module.exports = router;
