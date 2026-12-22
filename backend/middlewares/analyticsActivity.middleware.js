const { matchAction } = require("../services/analyticsActions");
const analytics = require("../services/analytics.service");

function makeAnalyticsActivity({ service = analytics, logger = line => console.info(line), now = Date.now } = {}) {
  // Fixed event names and skip reasons only; throttle repeated messages in busy terminals.
  const lastLogs = new Map();
  function skip(name, reason) {
    const cfg = service.settings();
    if (cfg.logEvents === false) return;
    const key = name + ":" + reason, at = now();
    if (lastLogs.has(key) && at - lastLogs.get(key) < 10000) return;
    lastLogs.set(key, at);
    try { logger("[GA4] SKIPPED | " + name + " | " + reason); } catch {}
  }
  return function analyticsActivity(req, res, next) {
    const name = matchAction(req.method, req.path);
    if (!name) return next();
    const cfg = service.settings();
    const raw = req.headers["x-analytics-context"];
    let context, reason;
    if (!cfg.enabled) reason = "server tracking disabled";
    else if (raw == null && req.body?.analytics == null) reason = "missing X-Analytics-Context / analytics body; frontend integration needed";
    else if (raw != null) {
      if (typeof raw !== "string" || raw.length > 1024) reason = "invalid analytics header";
      else try { context = JSON.parse(raw); } catch { reason = "invalid analytics header JSON"; }
    } else context = req.body.analytics;
    if (!reason) {
      if (context?.consent !== true) reason = "analytics consent not granted";
      else if (!["web", "android"].includes(context.platform)) reason = "unsupported analytics platform";
      else if (!cfg.streams[context.platform]?.ready) reason = "stream not configured";
      else {
        const validated = analytics.parseContext(context, cfg);
        if (!validated) reason = "missing or invalid SDK identifier";
        else if (!validated.requestId) reason = "missing or invalid request UUID";
      }
    }

    req.ga4ApiResult = reason ? "skipped: " + reason : "eligible; waiting for successful API response";
    // Do not count failed/aborted requests or forward the response body.
    const json = res.json;
    let successfulJSON = false;
    res.json = function (body) {
      successfulJSON = body != null && typeof body === "object" &&
        body.success !== false && body.error == null;
      req.ga4ApiResult = !successfulJSON || res.statusCode < 200 || res.statusCode >= 300 ? "skipped: unsuccessful API response" : reason ? "skipped: " + reason : "eligible; see GA4 queue/delivery log";
      return json.call(this, body);
    };
    res.once("finish", () => {
      if (!successfulJSON || res.statusCode < 200 || res.statusCode >= 300) {
        if (!reason) skip(name, "API request unsuccessful; no event sent");
        return;
      }
      if (reason) return skip(name, reason);
      void Promise.resolve().then(() => service.apiAction(name, context)).then(result => {
        if (result === false) skip(name, "event could not be queued");
      }).catch(() => skip(name, "analytics queue unavailable"));
    });
    return next();
  };
}
module.exports = { makeAnalyticsActivity };
