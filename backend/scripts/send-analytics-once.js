// Optional one-shot runner for scheduled/serverless deployments. On PM2/VPS use server.js worker.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const analytics = require("../services/analytics.service");
(async () => {
  if (!analytics.settings().enabled) return;
  try {
    await connectDB();
    await analytics.tick();
  } catch {
    console.error("GA4 one-shot run failed");
    process.exitCode = 1;
  } finally { await mongoose.disconnect(); }
})();
