const analytics = require("../services/analytics.service");
const mongoose = require("mongoose");
const Voucher = require("../models/voucher.model");
const Subscription = require("../models/subscription.model");
const Plan = require("../models/plan.model");
const User = require("../models/user.model");
const { OfferError, lookupCode, offerResponse } = require("../services/discountCodes.service");

async function claimVoucher({ code, userId }, {
  connection = mongoose.connection, Users = User, Vouchers = Voucher, Plans = Plan, Subscriptions = Subscription,
  now = () => new Date(),
} = {}) {
  return connection.transaction(async (session) => {
    const at = now();
    // Serialize redemption for the same user, even when two different codes are submitted.
    const account = await Users.updateOne({ _id: userId }, { $inc: { voucherRedemptionVersion: 1 } }, { session });
    if (!account.matchedCount) throw new OfferError(404, "User not found.");
    const voucher = await Vouchers.findOne({ code }).session(session);
    if (!voucher) throw new OfferError(400, "Invalid voucher code.");
    if (voucher.isUsed) {
      if (String(voucher.usedBy) === String(userId)) {
        const previous = await Subscriptions.findOne(voucher.subscription ?
          { _id: voucher.subscription, user: userId } : { user: userId, voucherCode: voucher.code }).session(session);
        if (previous) return { subscription: previous, repeated: true };
      }
      throw new OfferError(409, "Voucher has already been redeemed.");
    }
    if (voucher.isActive === false) throw new OfferError(400, "Voucher is inactive.");
    if (voucher.expiryDate && voucher.expiryDate <= at) throw new OfferError(400, "Voucher has expired.");

    const plan = await Plans.findOne({ _id: voucher.plan, isActive: true }).session(session);
    if (!plan) throw new OfferError(400, "The voucher plan is no longer active.");
    const days = plan.duration;
    const endDate = new Date(at.getTime() + days * 86400000);
    if (!Number.isSafeInteger(days) || days < 1 || !Number.isFinite(endDate.getTime())) {
      throw new OfferError(400, "The subscription plan has an invalid duration. Contact support.");
    }
    const existing = await Subscriptions.findOne({ user: userId, status: "active", endDate: { $gte: at } }).session(session);
    if (existing) throw new OfferError(409, "You already have an active subscription.");

    const [subscription] = await Subscriptions.create([{
      user: userId, plan: plan._id, amount: 0, voucherCode: voucher.code,
      startDate: at, endDate, status: "active",
    }], { session });
    const used = await Vouchers.updateOne({
      _id: voucher._id, isUsed: { $ne: true }, isActive: { $ne: false },
      $or: [{ expiryDate: null }, { expiryDate: { $gt: at } }],
    }, { $set: { isUsed: true, usedBy: userId, redeemedAt: at, subscription: subscription._id, validityDays: days } }, { session });
    if (!used.modifiedCount) throw new OfferError(409, "Voucher is no longer available.");
    return { subscription, repeated: false };
  });
}

exports.claimVoucher = claimVoucher;
exports.redeemVoucher = async (req, res) => {
  try {
    const { subscription, repeated } = await claimVoucher({ code: lookupCode(req.body?.code), userId: req.user.id });
    await analytics.voucherRedeemed(req, subscription, repeated);
    return res.json({ success: true, message: repeated ? "Voucher already applied to your account" : "Voucher applied successfully", subscription });
  } catch (err) { return offerResponse(res, err, "Unable to redeem voucher. Please try again."); }
};
