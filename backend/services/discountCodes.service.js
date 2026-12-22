const Promo = require("../models/promocode.model");
const Plan = require("../models/plan.model");
const mongoose = require("mongoose");

class OfferError extends Error {
  constructor(status, message, code = "INVALID_OFFER") {
    super(message); this.status = status; this.code = code;
  }
}

function normalizeCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) {
    throw new OfferError(400, "Use 3–40 letters, numbers, hyphens or underscores for the code.");
  }
  return code;
}

function lookupCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!code || code.length > 80) throw new OfferError(400, "Enter a valid code.");
  return code;
}

function objectId(value, label = "ID") {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
    throw new OfferError(400, "Invalid " + label + ".");
  }
  return value;
}

function offerAmount(promo, plan, now = new Date()) {
  if (!plan?.isActive) throw new OfferError(404, "Subscription plan not found or inactive.");
  if (!promo?.isActive) throw new OfferError(400, "Promo code is invalid or inactive.");
  if (promo.expiryDate && new Date(promo.expiryDate) <= now) throw new OfferError(400, "Promo code has expired.");
  if ((promo.usedCount || 0) + (promo.reservedOrders?.length || 0) >= (promo.maxUses || 100)) {
    throw new OfferError(409, "Promo limit reached or all remaining uses are reserved.", "PROMO_LIMIT");
  }
  if (promo.applicablePlans?.length && !promo.applicablePlans.some(id => String(id) === String(plan._id))) {
    throw new OfferError(400, "Promo code is not valid for this plan.");
  }
  const paise = Math.round(plan.price * 100);
  const value = promo.discountValue;
  if (!Number.isSafeInteger(paise) || paise <= 0 || !Number.isFinite(value) || value <= 0 ||
      !["flat", "percentage"].includes(promo.discountType)) throw new OfferError(400, "Discount is not valid for this plan.");
  const reduction = Math.round(promo.discountType === "percentage" ? paise * value / 100 : value * 100);
  if (reduction <= 0) throw new OfferError(400, "Discount rounds to zero on this plan.");
  if (paise - reduction < 1) throw new OfferError(400, "This discount would make the plan free. Use a voucher instead.");
  return { originalPrice: paise / 100, discount: reduction / 100, finalAmount: (paise - reduction) / 100 };
}

async function getPromoQuote(code, plan) {
  const promo = await Promo.findOne({ code: lookupCode(code) }).lean();
  return { promo, ...offerAmount(promo, plan) };
}

const heldCount = { $size: { $ifNull: ["$reservedOrders", []] } };
const assignedCount = { $add: [{ $ifNull: ["$usedCount", 0] }, heldCount] };

async function reservePromo(promo, plan, orderId, now = new Date()) {
  const result = await Promo.updateOne({
    _id: promo._id, isActive: true, discountType: promo.discountType, discountValue: promo.discountValue,
    reservedOrders: { $ne: orderId },
    $and: [
      { $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }] },
      { $or: [{ applicablePlans: { $exists: false } }, { applicablePlans: { $size: 0 } }, { applicablePlans: plan._id }] },
    ],
    $expr: { $lt: [assignedCount, { $ifNull: ["$maxUses", 100] }] },
  }, { $addToSet: { reservedOrders: orderId } });
  if (!result.modifiedCount) throw new OfferError(409, "This promo changed or is no longer available. Apply it again.", "PROMO_NOT_AVAILABLE");
}

async function releasePromo(promoId, orderId) {
  if (promoId) return Promo.updateOne({ _id: promoId, reservedOrders: orderId, settledOrders: { $ne: orderId } }, { $pull: { reservedOrders: orderId } });
  return { modifiedCount: 0 };
}

async function finishPromoOrder(payment, paidAmount) {
  if (!payment?.promoId) return;
  const paise = Math.round(Number(paidAmount) * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise !== Math.round(payment.amount * 100)) {
    throw new OfferError(409, "Gateway amount did not match the recorded promo order.", "ORDER_AMOUNT_MISMATCH");
  }
  // One atomic transition: the same order cannot increment the usage twice.
  await Promo.updateOne({ _id: payment.promoId, settledOrders: { $ne: payment.clientTxnId } }, {
    $pull: { reservedOrders: payment.clientTxnId }, $addToSet: { settledOrders: payment.clientTxnId }, $inc: { usedCount: 1 },
  });
}

function offerResponse(res, err, fallback) {
  if (err instanceof OfferError) return res.status(err.status).json({ success: false, message: err.message, code: err.code });
  if (err.code === 11000) return res.status(409).json({ success: false, message: "That code already exists.", code: "DUPLICATE_CODE" });
  if (err.name === "ValidationError" || err.name === "CastError") return res.status(400).json({ success: false, message: "Check the entered fields." });
  if (err.code === 20 || err.code === 263) return res.status(503).json({ success: false, message: "Voucher redemption is temporarily unavailable." });
  console.error(fallback, err);
  return res.status(500).json({ success: false, message: fallback });
}
module.exports = { OfferError, normalizeCode, lookupCode, objectId, offerAmount, getPromoQuote, reservePromo, releasePromo, finishPromoOrder, offerResponse, assignedCount };
