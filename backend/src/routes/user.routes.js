const router = require("express").Router();
const ctrl = require("../controllers/user.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.get("/", requireAuth, ctrl.listActive);

module.exports = router;
