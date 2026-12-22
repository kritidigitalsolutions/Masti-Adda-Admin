const Promo = require("../models/promocode.model");
const Payment = require("../models/payment.model");
const Subscription = require("../models/subscription.model");
const { releasePromo } = require("./discountCodes.service");

const terminal = new Set(["FAILED", "FAILURE", "CANCELLED", "CANCELED", "EXPIRED", "TIMEOUT", "ABORTED"]);
const MAX_CHECKS = 10;
const GRACE_MS = 35 * 60 * 1000; // PG3 session expires in 30 min; never infer terminal from elapsed time.
function isTerminalUnpaid(evidence) {
  if (!evidence || typeof evidence.status !== "string" || !terminal.has(evidence.status.trim().toUpperCase())) return false;
  if (String(evidence.statusCode || evidence.status_code || "") === "0000") return false;
  const paid = evidence.paidAmount ?? evidence.paid_amount;
  if (paid != null && String(paid).trim() !== "" && (!Number.isFinite(Number(paid)) || Number(paid) !== 0)) return false;
  return true;
}

function createReservationService({ Promos = Promo, Payments = Payment, Subscriptions = Subscription,
  enquiry = (...a) => require("../config/sabpaisa").enquireTransaction(...a),
  release = releasePromo, now = () => new Date() } = {}) {
  async function releaseVerifiedHold(order, evidence) {
    if (!isTerminalUnpaid(evidence) || !order?.clientTxnId || !order.promoId) return false;
    if (evidence.clientTxnId && evidence.clientTxnId !== order.clientTxnId) return false;
    const merchantTxn = evidence.merchantTxnId || evidence.merchant_txn_id;
    if (merchantTxn && merchantTxn !== order.merchantTxnId) return false;
    const gatewayId = evidence.paymentId || evidence.payment_id;
    if (gatewayId && order.paymentId && gatewayId !== order.paymentId) return false;
    if (await Subscriptions.exists({ $or: [
      { subscriptionId: order.clientTxnId }, ...(order.paymentId ? [{ paymentId: order.paymentId }] : []),
    ] })) return false;
    if (!await Promos.exists({ _id: order.promoId, reservedOrders: order.clientTxnId,
      settledOrders: { $ne: order.clientTxnId } })) return false;
    // A concurrent successful confirmation must not be overwritten.
    const result = await Payments.findOneAndUpdate({
      _id: order._id, clientTxnId: order.clientTxnId, promoId: order.promoId,
      status: { $in: ["pending", "failed"] }, paidAt: null, subscription: null,
    }, { $set: { status: "failed", "reservationTerminalStatus": evidence.status.trim().toUpperCase() } }, { returnDocument: "after" });
    if (!result) return false;
    // Release is guarded against a concurrent completed promo settlement.
    return Boolean((await release(order.promoId, order.clientTxnId))?.modifiedCount);
  }

  async function reconcilePromo(promoId) {
    const result = { checked: 0, released: 0, processing: 0, unavailable: 0, deferred: 0 };
    const promo = await Promos.findById(promoId).select("reservedOrders").lean();
    if (!promo) return null;
    const ids = [...new Set(promo.reservedOrders || [])];
    if (!ids.length) return result;
    // Query only small, oldest eligible batches. Fresh checkouts remain reserved.
    const orders = await Payments.find({ clientTxnId: { $in: ids }, promoId,
      status: { $in: ["pending", "failed"] }, paidAt: null, subscription: null,
      createdAt: { $lte: new Date(now().getTime() - GRACE_MS) },
      $or: [{ "reservationTerminalStatus": { $exists: false } },
        { "reservationTerminalStatus": { $ne: "SUCCESS" } }],
    }).select("_id clientTxnId merchantTxnId paymentId promoId status")
      .sort({ updatedAt: 1 }).limit(MAX_CHECKS).lean();
    result.deferred = Math.max(0, ids.length - orders.length);
    // At most ten status-only lookups, in batches of three. No payment creation.
    for (let i = 0; i < orders.length; i += 3) {
      await Promise.all(orders.slice(i, i + 3).map(async order => {
        result.checked++;
        try {
          const evidence = await enquiry(order.clientTxnId);
          if (!evidence || typeof evidence.status !== "string") { result.unavailable++; return; }
          if (isTerminalUnpaid(evidence)) {
            if (await releaseVerifiedHold(order, evidence)) result.released++;
            else result.processing++; // A paid/settled/raced order is deliberately preserved.
          } else {
            result.processing++;
            // Move the checked processing entry behind other old reservations.
            await Payments.updateOne({ _id: order._id, status: { $in: ["pending", "failed"] } },
              { $set: { "reservationCheckedAt": now() } });
          }
        } catch { result.unavailable++; }
      }));
    }
    return result;
  }
  return { releaseVerifiedHold, reconcilePromo };
}
module.exports = { isTerminalUnpaid, createReservationService, ...createReservationService() };
