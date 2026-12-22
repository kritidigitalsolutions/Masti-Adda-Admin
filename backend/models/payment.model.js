const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Plan",
      required: true,
      index: true,
    },
    clientTxnId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    merchantTxnId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    paymentId: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      trim: true,
    },
    paymentGateway: {
      type: String,
      default: "SabPaisa",
      trim: true,
    },
    status: {
      type: String,
      enum: ["pending", "success", "failed"],
      default: "pending",
      index: true,
    },
    promoId: { type: mongoose.Schema.Types.ObjectId, ref: "Promo", default: null },

    promoCode: {
      type: String,
      default: null,
      trim: true,
    },
    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subscription",
      default: null,
      index: true,
    },
    reservationTerminalStatus: { type: String, default: null },
    reservationCheckedAt: { type: Date, default: null },
    paidAt: {
      type: Date,
      default: null,
    },
    customerDetails: {
      name: { type: String, trim: true },
      email: { type: String, trim: true },
      phone: { type: String, trim: true },
    },
    gatewayResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    enquiryResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ user: 1, status: 1 });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ promoId: 1, status: 1, currency: 1, paidAt: -1 });
paymentSchema.index({ promoCode: 1, status: 1, currency: 1, paidAt: -1 });

module.exports = mongoose.model("Payment", paymentSchema);
