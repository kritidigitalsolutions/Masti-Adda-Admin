const User = require("../models/user.model");
const Subscription = require("../models/subscription.model");
const Plan = require("../models/plan.model");
const { objectId, OfferError, offerResponse } = require("../services/discountCodes.service");

const {
  expireSubscriptionIfNeeded,
} = require("../utils/subscription.helper");


// =====================================================
// 🔐 CREATE SUBSCRIPTION
// =====================================================
exports.verifySubscription = async (req, res) => {
  try {
    const userId = req.user.id;
    const plan = await Plan.findOne({ _id: objectId(req.body?.planId, "plan"), isActive: true });
    if (!plan) throw new OfferError(404, "Plan not found or inactive.");
    if (req.body?.promoCode || plan.price !== 0) {
      throw new OfferError(409, "Complete payment checkout for a paid plan or redeem a voucher.", "CHECKOUT_REQUIRED");
    }
    if (!await User.exists({ _id: userId })) throw new OfferError(404, "User not found.");
    const startDate = new Date();
    if (await Subscription.exists({ user: userId, status: "active", endDate: { $gte: startDate } })) {
      throw new OfferError(409, "You already have an active subscription.");
    }
    const endDate = new Date(startDate.getTime() + plan.duration * 86400000);
    const subscription = await Subscription.create({ user: userId, plan: plan._id, amount: 0, startDate, endDate, status: "active" });
    return res.json({ success: true, subscription });
  } catch (err) { return offerResponse(res, err, "Unable to activate subscription."); }
};

exports.cancelSubscription = async (
  req,
  res
) => {
  try {

    const userId = req.user.id;

    const {
      subscriptionId,
    } = req.body;

    if (
      !subscriptionId ||
      !userId
    ) {
      return res.status(400).json({
        success: false,
        message:
          "subscriptionId and userId required",
      });
    }

    const subscription =
      await Subscription.findOne({
        _id: subscriptionId,
        user: userId,
      });

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message:
          "Subscription not found",
      });
    }

    subscription.status =
      "cancelled";

    await subscription.save();

    res.status(200).json({
      success: true,
      message:
        "Subscription cancelled",
    });

  } catch (error) {

    console.error(
      "Cancel Subscription Error:",
      error
    );

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


// =====================================================
// 🧠 CHECK SUBSCRIPTION
// =====================================================
exports.checkSubscription = async (
  req,
  res
) => {
  try {

    const userId = req.user.id;

    let subscription =
      await Subscription.findOne({
        user: userId,
        status: "active",
      }).populate("plan");

    // auto expire
    subscription =
      await expireSubscriptionIfNeeded(
        subscription
      );

    // invalid subscription
    if (
      !subscription ||
      subscription.status !==
        "active"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "No active subscription",
      });
    }

    // remaining days
    let remainingDays = 0;

    if (subscription.endDate) {

      remainingDays = Math.max(
        0,
        Math.ceil(
          (
            new Date(
              subscription.endDate
            ) - new Date()
          ) /
            (
              1000 *
              60 *
              60 *
              24
            )
        )
      );
    }

    res.status(200).json({
      success: true,
      subscription,
      remainingDays,
    });

  } catch (error) {

    console.error(
      "Check Subscription Error:",
      error
    );

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};