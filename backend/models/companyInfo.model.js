const mongoose = require("mongoose");

const companyInfoSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      trim: true,
      default: "",
    },
    tagline: {
      type: String,
      trim: true,
      default: "",
    },
    supportEmail: {
      type: String,
      trim: true,
      default: "",
    },
    supportPhone: {
      type: String,
      trim: true,
      default: "",
    },

    // Physical Address
    address: {
      type: String,
      trim: true,
      default: "",
    },
    addressLine1: {
      type: String,
      trim: true,
      default: "",
    },
    addressLine2: {
      type: String,
      trim: true,
      default: "",
    },
    city: {
      type: String,
      trim: true,
      default: "",
    },
    state: {
      type: String,
      trim: true,
      default: "",
    },
    country: {
      type: String,
      trim: true,
      default: "",
    },
    postalCode: {
      type: String,
      trim: true,
      default: "",
    },

    // Geo-Location & Maps
    latitude: {
      type: Number,
      default: null,
    },
    longitude: {
      type: Number,
      default: null,
    },
    googleMapUrl: {
      type: String,
      trim: true,
      default: "",
    },

    // Branding & Legal
    copyrightText: {
      type: String,
      trim: true,
      default: "",
    },
    poweredBy: {
      type: String,
      trim: true,
      default: "",
    },

    // Social Links
    socialLinks: {
      facebook: { type: String, trim: true, default: "" },
      instagram: { type: String, trim: true, default: "" },
      twitter: { type: String, trim: true, default: "" },
      youtube: { type: String, trim: true, default: "" },
      linkedin: { type: String, trim: true, default: "" },
    },

    status: {
      type: String,
      enum: ["draft", "published"],
      default: "published",
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual property for concatenated formatted address
companyInfoSchema.virtual("formattedAddress").get(function () {
  const streetAddr = this.address || [this.addressLine1, this.addressLine2].filter(Boolean).join(", ");
  const parts = [
    streetAddr,
    this.city,
    this.state,
    this.country && this.postalCode ? `${this.country} - ${this.postalCode}` : (this.country || this.postalCode),
  ].filter(Boolean);
  return parts.join(", ");
});

module.exports = mongoose.model(
  "CompanyInfo",
  companyInfoSchema
);