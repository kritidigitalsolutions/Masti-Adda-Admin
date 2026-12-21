const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ["SIGNUP", "LOGIN", "ACCOUNT", "SECURITY"], required: true },
  createdAt: { type: Date, required: true },
  adminReadAt: { type: Date, default: null },
}, { versionKey: false });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });
schema.index({ adminReadAt: 1, createdAt: -1 });

module.exports = mongoose.model("AdminActivity", schema);
