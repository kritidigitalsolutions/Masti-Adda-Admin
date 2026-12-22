const mongoose = require("mongoose");

const voucherSchema =
  new mongoose.Schema(
    {
      // ========================================
      // VOUCHER CODE
      // ========================================

      code: {
        type: String,

        unique: true,

        required: true,

        uppercase: true,
        trim: true,

        index: true,
      },

      // ========================================
      // PLAN
      // ========================================

      plan: {
        type:
          mongoose.Schema.Types
            .ObjectId,

        ref: "Plan",

        required: true,

        index: true,
      },

      // ========================================
      // ACCESS DURATION AT REDEMPTION (also kept for legacy records)
      // ========================================

      validityDays: {
        type: Number,
        min: 1,
      },

      // ========================================
      // USED STATUS
      // ========================================

      deletedAt: { type: Date, default: null, index: true },
      isActive: { type: Boolean, default: true },
      redeemedAt: { type: Date, default: null },
      subscription: { type: mongoose.Schema.Types.ObjectId, ref: "Subscription", default: null },

      isUsed: {
        type: Boolean,

        default: false,

        index: true,
      },

      // ========================================
      // USED BY
      // ========================================

      usedBy: {
        type:
          mongoose.Schema.Types
            .ObjectId,

        ref: "User",

        default: null,
      },

      // ========================================
      // EXPIRY DATE
      // ========================================

      expiryDate: {
        type: Date,

        index: true,
      },

      // ========================================
      // OPTIONAL DESCRIPTION
      // ========================================

      description: {
        type: String,

        trim: true,

        default: "",
      },
    },

    {
      timestamps: true,
    }
  );


// ========================================
// EXPORT
// ========================================

module.exports = mongoose.model(
  "Voucher",
  voucherSchema
);