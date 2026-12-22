const Payment = require("../models/payment.model");
const Subscription = require("../models/subscription.model");

const asId = v => v == null ? "" : String(v._id || v);
const asCount = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
function promoUsage(row, confirmedClaims) {
  const storedCount = asCount(row.usedCount);
  const limit = asCount(row.maxUses ?? 100);
  const reservedCount = Array.isArray(row.reservedOrders) ? new Set(row.reservedOrders).size : 0;
  const usageNeedsReview = storedCount !== confirmedClaims;
  return {
    confirmedClaims, reservedCount, usageNeedsReview,
    // Capacity is governed by the redemption ledger. Never promise a slot if counters disagree.
    remainingUses: usageNeedsReview ? null : Math.max(0, limit - confirmedClaims),
    checkoutAvailable: usageNeedsReview ? null : Math.max(0, limit - storedCount - reservedCount),
  };
}
function voucherUsage(row, subscriptions) {
  const usedBy = asId(row.usedBy);
  const createdAt = new Date(row.createdAt || 0);
  const found = usedBy && subscriptions.find(s =>
    s.voucherCode === row.code && asId(s.user) === usedBy && s.amount === 0 &&
    new Date(s.startDate || s.createdAt) >= createdAt &&
    (!row.subscription || asId(row.subscription) === asId(s._id)));
  const confirmedClaims = row.isUsed === true && found ? 1 : 0;
  return {
    confirmedClaims,
    usageNeedsReview: Boolean(row.isUsed) !== Boolean(found),
    remainingUses: Boolean(row.isUsed) !== Boolean(found) ? null : confirmedClaims ? 0 : 1,
  };
}

// Source of truth: successful positive INR Payment tied to a matching paid
// subscription, not stored counters or a reservation. An old reused code
// cannot be attributed to a newly created promo.
async function loadPromoUsage(rows, Payments = Payment) {
  const counts = new Map();
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const clauses = batch.map(row => ({
      paidAt: { $gte: row.createdAt || new Date(0) },
      $or: [{ promoId: row._id }, { promoId: null, promoCode: row.code }],
    }));
    // Three indexed joins cover linked, modern order-ID and legacy gateway-ID records.
    const matches = await Payments.aggregate([
      { $match: { status: "success", currency: "INR", amount: { $gt: 0 }, $or: clauses } },
      { $lookup: { from: Subscription.collection.name, localField: "subscription", foreignField: "_id", as: "linked" } },
      { $lookup: { from: Subscription.collection.name, localField: "clientTxnId", foreignField: "subscriptionId", as: "byOrder" } },
      { $lookup: { from: Subscription.collection.name, let: { gateway: { $ifNull: ["$paymentId", ""] } }, pipeline: [{ $match: { $expr: { $and: [{ $ne: ["$$gateway", ""] }, { $eq: ["$paymentId", "$$gateway"] }] } } }], as: "byGateway" } },
      { $set: { matched: { $filter: {
        input: { $setUnion: ["$linked", "$byOrder", "$byGateway"] }, as: "s",
        cond: { $and: [
          { $eq: ["$$s.user", "$user"] }, { $eq: ["$$s.plan", "$plan"] },
          { $eq: ["$$s.amount", "$amount"] }, { $eq: [{ $ifNull: ["$$s.currency", "INR"] }, "INR"] },
          { $eq: [{ $ifNull: ["$$s.voucherCode", ""] }, ""] },
          { $eq: ["$$s.promoCode", "$promoCode"] }, { $ne: [{ $ifNull: ["$promoCode", ""] }, ""] },
          { $or: [
            { $eq: ["$$s.subscriptionId", "$clientTxnId"] },
            { $and: [{ $ne: [{ $ifNull: ["$subscription", null] }, null] }, { $eq: ["$$s._id", "$subscription"] }] },
            { $and: [{ $ne: [{ $ifNull: ["$paymentId", ""] }, ""] }, { $eq: ["$$s.paymentId", "$paymentId"] }] },
          ] },
        ] },
      } } } },
      { $match: { "matched.0": { $exists: true } } },
      { $group: { _id: { promoId: { $ifNull: ["$promoId", null] }, code: "$promoCode" }, count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 8000 });
    for (const record of matches) {
      const row = record._id.promoId ? batch.find(p => asId(p._id) === asId(record._id.promoId)) :
        batch.find(p => p.code === record._id.code);
      if (row) counts.set(asId(row._id), (counts.get(asId(row._id)) || 0) + record.count);
    }
  }
  return rows.map(row => promoUsage(row, counts.get(asId(row._id)) || 0));
}
async function loadVoucherUsage(rows, Subscriptions = Subscription) {
  const result = [];
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const clauses = batch.filter(row => row.usedBy).map(row => ({
      voucherCode: row.code, user: row.usedBy?._id || row.usedBy, amount: 0, startDate: { $gte: row.createdAt || new Date(0) },
    }));
    const subs = clauses.length ? await Subscriptions.find({ $or: clauses })
      .select("_id voucherCode user amount startDate createdAt").maxTimeMS(8000).lean() : [];
    for (const row of batch) result.push(voucherUsage(row, subs));
  }
  return result;
}
module.exports = { promoUsage, voucherUsage, loadPromoUsage, loadVoucherUsage };
