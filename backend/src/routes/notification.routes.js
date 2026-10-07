const router = require("express").Router();
const ctrl = require("../controllers/notification.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.use(requireAuth);
router.get("/", ctrl.list);
router.get("/poll", ctrl.poll);
router.get("/unread-count", ctrl.unreadCount);
router.patch("/read-all", ctrl.markAllRead);
router.patch("/:id/read", ctrl.markRead);
router.delete("/:id", ctrl.remove);

module.exports = router;
