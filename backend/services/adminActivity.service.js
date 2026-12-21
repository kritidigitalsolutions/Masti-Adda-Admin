const Activity = require("../models/adminActivity.model");

const templates = {
  signup: ["SIGNUP", "New user registered", "Users"],
  login: ["LOGIN", "User logged in", "Users"],
  deletionRequested: ["ACCOUNT", "Account deletion requested", "Delete Account Requests"],
  deletionApproved: ["ACCOUNT", "Account deletion approved", "Delete Account Requests"],
  deletionRejected: ["ACCOUNT", "Account deletion rejected", "Delete Account Requests"],
};
const channels = { phone: "Phone OTP", google: "Google", web: "Website", profile: "Profile completion" };
const FIVE_MINUTES = 300000;

function makeActivity(event, reference, channel, now = new Date()) {
  const spec = Object.hasOwn(templates, event) ? templates[event] : null;
  if (!spec || !/^[a-f0-9]{24}$/i.test(String(reference ?? ""))) return null;
  const [type, title, target] = spec;
  const source = Object.hasOwn(channels, channel) ? channels[channel] : null;
  const key = event === "login" ? event + ":" + (source ?? "unknown") + ":" + Math.floor(+now / FIVE_MINUTES) : event;
  const message = type === "ACCOUNT"
    ? "Open " + target + " to review the request."
    : (type === "SIGNUP" ? "Account created" : "Signed in") + (source ? " via " + source : "") + ". Open Users for account details.";
  return { _id: key + ":" + String(reference).toLowerCase(), type, title, message, createdAt: now };
}

// The admin-only record must never block login or deletion requests.
async function recordAdminActivity(event, reference, channel) {
  const item = makeActivity(event, reference, channel);
  if (!item) return false;
  try {
    await Activity.updateOne({ _id: item._id }, { $setOnInsert: item }, { upsert: true });
    return true;
  } catch (error) {
    if (error?.code === 11000) return true; // concurrent retry
    console.warn("Could not record admin activity:", event, error?.name);
    return false;
  }
}

module.exports = { makeActivity, recordAdminActivity };
