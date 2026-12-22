const express = require("express");
const { isAdmin } = require("../../middlewares/admin.middleware");
const { summary } = require("../../controllers/admin/analytics.controller");
const router = express.Router();
router.get("/summary", isAdmin, summary);
module.exports = router;
