// Read-only operational audit. Never resets, deletes, or changes billing/offer state.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Promo = require("../models/promocode.model");
const Voucher = require("../models/voucher.model");
const { loadPromoUsage, loadVoucherUsage } = require("../services/offerUsage.service");
(async () => {
  try {
    await connectDB();
    let report = { promoRecords: 0, voucherRecords: 0, promoReview: [], voucherReview: [] };
    for (const [model, load, label] of [[Promo,loadPromoUsage,"promo"],[Voucher,loadVoucherUsage,"voucher"]]) {
      let cursor;
      do {
        const rows = await model.find(cursor ? { _id: { $gt: cursor } } : {}).sort({ _id: 1 }).limit(100).lean();
        if (!rows.length) break;
        cursor = rows.at(-1)._id;
        const usage = await load(rows);
        report[label+"Records"] += rows.length;
        usage.forEach((u,i) => {
          if (u.usageNeedsReview) report[label+"Review"].push({
            id: String(rows[i]._id), recorded: label==="promo" ? rows[i].usedCount : Number(Boolean(rows[i].isUsed)),
            confirmed: u.confirmedClaims, holds: u.reservedCount || 0,
          });
        });
      } while(cursor);
    }
    console.log(JSON.stringify(report,null,2)); // IDs/counts only. No code, user or secret.
  } catch { console.error("Offer count audit failed"); process.exitCode=1; }
  finally { await mongoose.disconnect(); }
})();
