const mongoose = require("mongoose");

// Kept apart from Payment: analytics IDs are never serialized in customer
// payment responses or admin billing exports.
const schema = new mongoose.Schema({
  _id: String, // canonical original clientTxnId
  context: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
  payment: { type: mongoose.Schema.Types.ObjectId, required: true },
  expireAt: { type: Date, required: true },
  // Classic callback needs independently verified gateway enquiry.
  needsEnquiry: { type: Boolean, default: false },
  nextEnquiryAt: Date,
  enquiryAttempts: { type: Number, default: 0 },
}, { timestamps: true, versionKey: false });
schema.index({ needsEnquiry: 1, nextEnquiryAt: 1 });
schema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model("AnalyticsCheckout", schema);
