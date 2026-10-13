const router = require("express").Router();
const ctrl = require("../controllers/product.controller");
const { requireAuth } = require("../middlewares/auth.middleware");

router.get("/", ctrl.list);
router.get("/mine", requireAuth, ctrl.mine);
router.get("/seller/:id", ctrl.bySeller);
router.get("/:id(\\d+)", ctrl.getOne);
router.get("/:id(\\d+)/review-eligibility", requireAuth, ctrl.reviewEligibility);
router.post("/", requireAuth, ctrl.create);
router.patch("/:id", requireAuth, ctrl.update);
router.delete("/:id", requireAuth, ctrl.remove);
router.post("/:id/views", ctrl.incrementViews);
router.post("/:id/reviews", requireAuth, ctrl.addReview);
router.post("/reviews/:reviewId/report", requireAuth, ctrl.reportReview);
router.delete("/reviews/:reviewId", requireAuth, ctrl.deleteOwnReview);

module.exports = router;
