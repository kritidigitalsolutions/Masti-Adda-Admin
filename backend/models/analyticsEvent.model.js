const mongoose = require("mongoose");
const { actionNames } = require("../services/analyticsActions");

// ID is a deterministic event hash; MongoDB's built-in _id index provides
// cross-process deduplication even if secondary indexes are still building.
const schema = new mongoose.Schema({
  _id: String,
  stream: { type: String, enum: ["web", "android"], required: true },
  name: { type: String, enum: ["purchase", "promo_quote_success", "voucher_redeemed", ...actionNames], required: true },
  context: { type: mongoose.Schema.Types.Mixed, select: false },
  params: { type: mongoose.Schema.Types.Mixed, select: false },
  occurredAt: { type: Date, required: true, index: true },
  status: { type: String, enum: ["queued", "dispatching", "accepted", "uncertain", "expired"], default: "queued" },
  claimedAt: Date,
  finishedAt: Date,
  reason: String,
  expireAt: { type: Date, required: true },
}, { timestamps: true, versionKey: false });
schema.index({ status: 1, occurredAt: 1 });
schema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model("AnalyticsEvent", schema);
