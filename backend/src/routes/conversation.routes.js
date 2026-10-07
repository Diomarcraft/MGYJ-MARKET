const router = require("express").Router();
const ctrl = require("../controllers/conversation.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.use(requireAuth);
router.get("/", ctrl.list);
router.get("/unread-count", ctrl.unreadCount);
router.post("/start", ctrl.startFromProduct);
router.get("/:id/messages", ctrl.messages);
router.post("/:id/messages", ctrl.sendMessage);

module.exports = router;
