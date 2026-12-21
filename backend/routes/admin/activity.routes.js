const express = require("express");
const Activity = require("../../models/adminActivity.model");
const { isAdmin } = require("../../middlewares/admin.middleware");
const { getAdminInbox, adminNotificationDto } = require("../../services/adminNotificationInbox.service");
const router = express.Router();

router.use(isAdmin, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

const run = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (error) {
    console.error("Admin activity request failed:", error?.name);
    res.status(500).json({ success: false, message: "Could not update admin activity." });
  }
};

router.get("/inbox", run(async (req, res) => {
  res.json({ success: true, data: await getAdminInbox(Activity) });
}));

router.get("/", run(async (req, res) => {
  const filter = req.query.status === "unread" ? { adminReadAt: null } : {};
  const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const limit = 20;
  const [result] = await Activity.aggregate([
    { $match: filter },
    { $sort: { createdAt: -1, _id: -1 } },
    { $facet: {
      rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      total: [{ $count: "count" }],
    } },
  ]);
  res.json({ success: true, data: (result?.rows ?? []).map(adminNotificationDto), total: result?.total?.[0]?.count ?? 0, page, limit });
}));

router.patch("/mark-all-read", run(async (req, res) => {
  await Activity.updateMany({ adminReadAt: null }, { $set: { adminReadAt: new Date() } });
  res.json({ success: true });
}));

router.patch("/:id/read", run(async (req, res) => {
  const row = await Activity.findByIdAndUpdate(req.params.id, { $set: { adminReadAt: new Date() } });
  if (!row) return res.status(404).json({ success: false, message: "Activity not found" });
  res.json({ success: true });
}));

module.exports = router;
