const analytics = require("../services/analytics.service");
const Plan = require("../models/plan.model");
const { objectId, getPromoQuote, offerResponse } = require("../services/discountCodes.service");

exports.applyPromo = async (req, res) => {
  try {
    const plan = await Plan.findOne({ _id: objectId(req.body?.planId, "plan"), isActive: true });
    const { originalPrice, discount, finalAmount } = await getPromoQuote(req.body?.code, plan);
    await analytics.promoQuote(req, { discount, finalAmount }, plan);
    return res.json({ success: true, originalPrice, discount, finalAmount });
  } catch (err) { return offerResponse(res, err, "Unable to apply promo code."); }
};
