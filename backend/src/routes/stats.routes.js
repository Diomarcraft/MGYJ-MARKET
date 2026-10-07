const router = require("express").Router();
const ctrl = require("../controllers/stats.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.get("/mine", requireAuth, ctrl.mine);

module.exports = router;
