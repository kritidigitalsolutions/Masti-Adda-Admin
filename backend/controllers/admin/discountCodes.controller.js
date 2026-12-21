const Promo = require("../../models/promocode.model");
const Voucher = require("../../models/voucher.model");
const Plan = require("../../models/plan.model");
const { OfferError, normalizeCode, objectId, offerResponse, assignedCount } = require("../../services/discountCodes.service");

const own = (source, key) => Object.prototype.hasOwnProperty.call(source, key);
function finite(value, label, min, max, integer = false) {
  const n = (typeof value === "number" || (typeof value === "string" && value.trim())) ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new OfferError(400, label + " must be " + (integer ? "a whole number " : "") + "between " + min + " and " + max + ".");
  }
  return n;
}

function parseExpiry(value) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new OfferError(400, "Expiry must be a valid date (YYYY-MM-DD).");
  }
  const check = new Date(value + "T00:00:00Z");
  if (isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== value) throw new OfferError(400, "Invalid expiry date.");
  return new Date(value + "T23:59:59.999+05:30");
}

async function ensurePlans(ids) {
  if (ids.length && await Plan.countDocuments({ _id: { $in: ids }, isActive: true }) !== ids.length) {
    throw new OfferError(400, "Select existing, active subscription plans.");
  }
}

function status(row, promo, at = new Date()) {
  if (!promo && row.isUsed) return "Redeemed";
  if (row.isActive === false) return "Inactive";
  if (row.expiryDate && new Date(row.expiryDate) <= at) return "Expired";
  if (promo && (row.usedCount || 0) + (row.reservedOrders?.length || 0) >= (row.maxUses || 100)) return "Limit reached";
  return "Active";
}

function dto(source, promo) {
  const row = source.toObject ? source.toObject() : source;
  const { reservedOrders, settledOrders, ...visible } = row;
  return { ...visible, status: status(row, promo), isActive: row.isActive !== false,
    ...(promo ? { reservedCount: reservedOrders?.length || 0 } : { validityDays: row.isUsed ? row.validityDays ?? null : row.plan?.duration ?? null }) };
}

async function payload(body, promo, existing) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new OfferError(400, "Invalid request data.");
  const fields = {};
  const read = (key) => !existing || own(body, key);
  if (read("code")) {
    const sameCode = existing && typeof body.code === "string" && body.code.trim().toUpperCase() === existing.code;
    fields.code = sameCode ? existing.code : normalizeCode(body.code);
  }
  if (read("description")) {
    if (body.description != null && (typeof body.description !== "string" || body.description.length > 400)) throw new OfferError(400, "Description must be 400 characters or fewer.");
    fields.description = body.description?.trim() || "";
  }
  if (read("expiryDate") && body.expiryDate !== undefined) {
    // Date-only form values use end-of-day IST; accept existing clients' ISO timestamps.
    const value = body.expiryDate;
    const exact = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value);
    fields.expiryDate = exact && !isNaN(new Date(value)) ? new Date(value) : parseExpiry(value);
  }
  if (read("isActive") && body.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") throw new OfferError(400, "Invalid active status.");
    fields.isActive = body.isActive;
  }
  if (promo) {
    if (read("discountType")) {
      if (!["percentage", "flat"].includes(body.discountType)) throw new OfferError(400, "Choose percentage or flat discount.");
      fields.discountType = body.discountType;
    }
    const discountType = fields.discountType ?? existing?.discountType;
    if (read("discountValue") || own(fields, "discountType")) {
      const value = finite(body.discountValue ?? existing?.discountValue, "Discount", 0.01, discountType === "percentage" ? 99.99 : 1000000);
      if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-7) throw new OfferError(400, "Discount supports up to two decimal places.");
      fields.discountValue = value;
    }
    if (read("maxUses")) fields.maxUses = finite(body.maxUses ?? 100, "Usage limit", 1, 100000, true);
    if (read("applicablePlans")) {
      const ids = body.applicablePlans ?? [];
      if (!Array.isArray(ids) || ids.length > 50) throw new OfferError(400, "Select up to 50 plans.");
      fields.applicablePlans = [...new Set(ids.map((id) => objectId(id, "plan")))];
      await ensurePlans(fields.applicablePlans);
    }
  } else {
    if (read("plan")) {
      fields.plan = objectId(body.plan, "plan");
      const plan = await Plan.findOne({ _id: fields.plan, isActive: true }).select("duration").lean();
      if (!plan) throw new OfferError(400, "Select an existing, active subscription plan.");
      if (!Number.isSafeInteger(plan.duration) || plan.duration < 1 || plan.duration > 100000000) {
        throw new OfferError(400, "The selected plan has an invalid duration.");
      }
    }
    // Older clients may still send validityDays; the voucher cannot override the plan.
  }
  return fields;
}

function makeAdminOffers(promo) {
  const Model = promo ? Promo : Voucher;
  const key = promo ? "promo" : "voucher";
  const prepare = (query) => promo ? query.populate("applicablePlans", "name price isActive") : query.populate([{ path: "plan", select: "name price isActive duration" }, { path: "usedBy", select: "name" }]);
  async function list(_req, res) {
    try {
      const rows = await prepare(Model.find().sort({ createdAt: -1, _id: -1 })).lean();
      return res.json({ success: true, [key + "s"]: rows.map((row) => dto(row, promo)) });
    } catch (err) { return offerResponse(res, err, "Unable to load codes."); }
  }
  async function create(req, res) {
    try {
      const doc = await Model.create(await payload(req.body, promo));
      if (!promo) await prepare(doc);
      return res.status(201).json({ success: true, [key]: dto(doc, promo) });
    } catch (err) { return offerResponse(res, err, "Unable to create code."); }
  }
  async function update(req, res) {
    try {
      const id = objectId(req.params.id);
      const old = await Model.findById(id).lean();
      if (!old) throw new OfferError(404, "Code not found.");
      if (!promo && old.isUsed) throw new OfferError(409, "Redeemed vouchers cannot be edited.");
      const fields = await payload(req.body, promo, old);
      const query = { _id: id, updatedAt: old.updatedAt };
      if (!promo) query.isUsed = { $ne: true };
      if (promo) {
        const rename = fields.code && fields.code !== old.code;
        if (rename) {
          if (old.usedCount > 0 || old.reservedOrders?.length) throw new OfferError(409, "That promo has payment activity. Create a new code to change its name.");
          query.$expr = { $eq: [assignedCount, 0] };
        } else if (fields.maxUses !== undefined) {
          query.$expr = { $lte: [assignedCount, fields.maxUses] };
        }
      }
      const updated = await prepare(Model.findOneAndUpdate(query, { $set: fields }, { new: true, runValidators: true }));
      if (!updated) throw new OfferError(409, "Code changed or the usage limit is below existing uses. Refresh and try again.");
      return res.json({ success: true, [key]: dto(updated, promo) });
    } catch (err) { return offerResponse(res, err, "Unable to update code."); }
  }
  async function deactivate(req, res) {
    try {
      const found = await Model.findByIdAndUpdate(objectId(req.params.id), { $set: { isActive: false } }, { new: true });
      if (!found) throw new OfferError(404, "Code not found.");
      return res.json({ success: true, message: "Code disabled. History retained." });
    } catch (err) { return offerResponse(res, err, "Unable to disable code."); }
  }
  return { list, create, update, deactivate };
}
module.exports = { makeAdminOffers, parseExpiry, payload, status };
