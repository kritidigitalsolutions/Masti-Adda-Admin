const Payment = require("../../models/payment.model");
const Voucher = require("../../models/voucher.model");
const AnalyticsEvent = require("../../models/analyticsEvent.model");
const { settings } = require("../../services/analytics.service");

function makeSummary({ Payments = Payment, Vouchers = Voucher, Events = AnalyticsEvent,
  config = settings, now = () => new Date() } = {}) {
  return async (req, res) => {
    const days = req.query.days == null ? 30 : Number(req.query.days);
    if (![7, 30, 90].includes(days) || (req.query.days != null && typeof req.query.days !== "string")) {
      return res.status(400).json({ success: false, message: "Choose 7, 30 or 90 days." });
    }
    try {
      const until = now(), since = new Date(until.getTime() - days * 86400000);
      // Actual paid records, not GA browser reports or a count of active subscriptions.
      const [paid, redeemed, eventRows] = await Promise.all([
        Payments.aggregate([
          { $match: { status: "success", currency: "INR", amount: { $gt: 0 }, paidAt: { $gte: since, $lte: until } } },
          { $group: { _id: null,
            payments: { $sum: 1 }, revenuePaise: { $sum: { $round: [{ $multiply: ["$amount", 100] }, 0] } },
            promoPayments: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$promoId", null] }, null] }, 1, 0] } },
          } },
        ]).option({ maxTimeMS: 8000 }),
        Vouchers.countDocuments({ isUsed: true, redeemedAt: { $gte: since, $lte: until } }).maxTimeMS(8000),
        Events.aggregate([
          { $match: { occurredAt: { $gte: since, $lte: until } } },
          { $group: { _id: { name: "$name", stream: "$stream", status: "$status" }, count: { $sum: 1 } } },
        ]).option({ maxTimeMS: 8000 }),
      ]);
      const state = config();
      const first = paid[0] || {};
      return res.json({
        success: true, period: { days, since, until }, currency: "INR",
        business: { paidPayments: first.payments || 0, recordedRevenue: (first.revenuePaise || 0) / 100,
          paidPromoOrders: first.promoPayments || 0, redeemedVouchers: redeemed },
        delivery: {
          enabled: state.enabled,
          streams: { web: state.streams.web.ready, android: state.streams.android.ready },
          retentionDays: 30,
          events: eventRows.map(({ _id, count }) => ({ name: _id.name, stream: _id.stream, status: _id.status, count })),
        },
        dashboardUrl: "https://analytics.google.com/analytics/web/#/a411432705p558279193/reports",
      });
    } catch {
      return res.status(503).json({ success: false, message: "Analytics metrics are temporarily unavailable." });
    }
  };
}
module.exports = { summary: makeSummary(), makeSummary };
