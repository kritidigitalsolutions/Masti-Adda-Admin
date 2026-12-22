const crypto = require("node:crypto");
const { actionNames } = require("./analyticsActions");
const allowedActions = new Set(actionNames);
const knownEvents = new Set(["purchase", "promo_quote_success", "voucher_redeemed", ...actionNames]);
const AnalyticsEvent = require("../models/analyticsEvent.model");
const AnalyticsCheckout = require("../models/analyticsCheckout.model");
const Payment = require("../models/payment.model");
const Subscription = require("../models/subscription.model");

const HOUR = 3600000;
const MAX_EVENT_AGE = 48 * HOUR; // GA attribution window; never backdate older events.
const RETENTION = 30 * 24 * HOUR;
const objectId = /^[a-f0-9]{24}$/i;
const orderPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const id = (v) => typeof v === "string" && objectId.test(v) ? v : null;
const stringId = (v) => v == null ? "" : String(v._id || v);
const hash = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const safeOrder = (v) => typeof v === "string" && orderPattern.test(v);

function settings(env = process.env) {
  const enabled = env.GA4_ENABLED === "true";
  const webId = env.GA4_WEB_MEASUREMENT_ID || "G-6GY2TN93JV";
  const androidId = env.GA4_ANDROID_FIREBASE_APP_ID || "1:163739706839:android:b8020bc231fac0730f1792";
  const webSecret = env.GA4_WEB_API_SECRET?.trim();
  const androidSecret = env.GA4_ANDROID_API_SECRET?.trim();
  return {
    enabled,
    logEvents: env.GA4_LOG_EVENTS !== "false",
    streams: {
      web: { id: webId, secret: webSecret, ready: !!(enabled && /^G-[A-Z0-9]+$/.test(webId) && webSecret) },
      android: { id: androidId, secret: androidSecret, ready: !!(enabled && /^1:\d+:android:[a-f0-9]+$/.test(androidId) && androidSecret) },
    },
  };
}

function parseContext(input, cfg = settings()) {
  if (!input || typeof input !== "object" || Array.isArray(input) || input.consent !== true) return null;
  if (input.platform !== "web" && input.platform !== "android") return null;
  if (!cfg.streams[input.platform]?.ready) return null;
  const identifier = input.platform === "web" ? input.clientId : input.appInstanceId;
  // Accept only SDK-issued format; never substitute an account ID or fake ID.
  const valid = input.platform === "web" ? /^\d{1,20}\.\d{1,20}$/ : /^[a-f0-9]{32}$/i;
  if (typeof identifier !== "string" || !valid.test(identifier)) return null;
  const result = { platform: input.platform, identifier };
  if (Number.isSafeInteger(input.sessionId) && input.sessionId > 0) result.sessionId = input.sessionId;
  if (typeof input.requestId === "string" && uuid.test(input.requestId)) result.requestId = input.requestId.toLowerCase();
  return result;
}

function paise(value) {
  // Strict decimal monetary input: never accept partial strings or guessed values.
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const n = Number(value);
  const rounded = Math.round(n * 100);
  return Number.isFinite(n) && Number.isSafeInteger(rounded) && rounded >= 0 && Math.abs(n * 100 - rounded) < 1e-6
    ? rounded : null;
}

function gatewayAmount(evidence) {
  if (!evidence || typeof evidence !== "object") return null;
  const status = typeof evidence.status === "string" ? evidence.status.toUpperCase() : "";
  const code = evidence.statusCode == null ? "" : String(evidence.statusCode);
  if (status && status !== "SUCCESS") return null;
  if (code && code !== "0000") return null;
  if (status !== "SUCCESS" && code !== "0000") return null;
  if (evidence.currency && String(evidence.currency).toUpperCase() !== "INR") return null;
  if (evidence.amountPaise != null) {
    const cents = evidence.amountPaise;
    if (typeof cents === "string" && !/^\d+$/.test(cents)) return null;
    if (typeof cents !== "number" && typeof cents !== "string") return null;
    const n = Number(cents);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  const value = paise(evidence.paidAmount ?? evidence.amount);
  return value > 0 ? value : null;
}

function purchaseParams(payment, subscription, evidence) {
  if (!payment || !subscription || !safeOrder(payment.clientTxnId)) return null;
  const plan = id(stringId(payment.plan));
  if (!plan || stringId(subscription.plan) !== plan || !id(stringId(payment.user)) ||
      stringId(subscription.user) !== stringId(payment.user) ||
      subscription.subscriptionId !== payment.clientTxnId ||
      String(payment.currency || "").toUpperCase() !== "INR" ||
      String(subscription.currency || "INR").toUpperCase() !== "INR" ||
      subscription.voucherCode) return null;
  const actual = gatewayAmount(evidence);
  if (actual == null || actual !== paise(payment.amount) || actual !== paise(subscription.amount)) return null;
  if (evidence.clientTxnId && evidence.clientTxnId !== payment.clientTxnId) return null;
  if (evidence.merchantTxnId && evidence.merchantTxnId !== payment.merchantTxnId) return null;
  const evidencePlan = evidence.metadata?.planId || evidence.udfData?.udf1 || evidence.udf1 || evidence.planId;
  const evidenceUser = evidence.metadata?.userId || evidence.udfData?.udf2 || evidence.udf2 || evidence.userId;
  if (evidencePlan && String(evidencePlan) !== plan) return null;
  if (evidenceUser && String(evidenceUser) !== stringId(payment.user)) return null;
  return {
    // Opaque canonical transaction ID rather than a real payment-status lookup key.
    transaction_id: hash("purchase", payment.clientTxnId),
    currency: "INR",
    value: actual / 100,
    promo_used: payment.promoId ? 1 : 0,
    items: [{ item_id: plan, item_name: "Subscription", price: actual / 100, quantity: 1 }],
  };
}

function buildPayload(event) {
  const context = event.context;
  const { identifier, platform, sessionId } = context;
  return {
    ...(platform === "web" ? { client_id: identifier } : { app_instance_id: identifier }),
    timestamp_micros: new Date(event.occurredAt).getTime() * 1000,
    consent: { ad_user_data: "DENIED", ad_personalization: "DENIED" },
    events: [{
      name: event.name,
      params: {
        ...event.params,
        event_id: event._id,
        ...(sessionId ? { session_id: sessionId } : {}),
      },
    }],
  };
}

function createService({ Events = AnalyticsEvent, Checkouts = AnalyticsCheckout, Payments = Payment,
  Subscriptions = Subscription, now = () => new Date(), getSettings = settings,
  transport = globalThis.fetch, enquire = (...args) => require("../config/sabpaisa").enquireTransaction(...args),
  warn = () => console.warn("[GA4] WARNING | analytics operation unavailable; business operation unaffected"),
  logger = line => console.info(line), } = {}) {
  function logDelivery(stage, name, platform, httpStatus, paramNames) {
    if (getSettings().logEvents === false) return;
    // Never include identifiers, event payloads, credentials, URLs or exception text.
    const eventName = knownEvents.has(name) ? name : "unknown_event";
    const stream = platform === "web" || platform === "android" ? platform : "unknown";
    const code = Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? " | HTTP " + httpStatus : "";
    const safeFields = new Set(["source", "currency", "value", "promo_used", "items", "transaction_id", "plan_id", "discount_amount", "final_amount", "event_id", "session_id"]);
    const fields = Array.isArray(paramNames) ? paramNames.filter(key=>safeFields.has(key)) : [];
    try { logger("[GA4] " + now().toISOString() + " | " + stage + " | " + stream.toUpperCase() + " | " + eventName + code +
      (fields.length ? " | fields=" + fields.join(",") : "")); }
    catch { /* A logging failure must never affect analytics or business logic. */ }
  }
  async function safe(work, maxWaitMs = 0) {
    let timer;
    const operation = Promise.resolve().then(work).catch(() => {
      warn(); return false; // Never log URLs, secrets, IDs or gateway response.
    });
    if (!maxWaitMs) return operation;
    try {
      return await Promise.race([operation, new Promise(resolve => {
        timer = setTimeout(() => { warn(); resolve(false); }, maxWaitMs);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function enqueue(name, key, context, params, occurredAt = now()) {
    if (!context || !getSettings().streams[context.platform]?.ready) return false;
    if (!(occurredAt instanceof Date) || !Number.isFinite(occurredAt.getTime()) ||
        now() - occurredAt < -60000 || now() - occurredAt >= MAX_EVENT_AGE) return false;
    // Explicit whitelisted values only; unique _id makes parallel requests safe.
    const _id = hash(name, key);
    const { platform, identifier, sessionId } = context;
    const result = await Events.updateOne({ _id }, { $setOnInsert: {
      _id, name, stream: platform, context: { platform, identifier, ...(sessionId ? { sessionId } : {}) },
      params, occurredAt, status: "queued", expireAt: new Date(occurredAt.getTime() + RETENTION),
    } }, { upsert: true, setDefaultsOnInsert: false });
    if (result?.upsertedCount === 1) logDelivery("QUEUED", name, platform);
    return true;
  }
  function conversionContext(req, name, needsRequestId = false) {
    const input = req.body?.analytics, cfg = getSettings();
    const parsed = parseContext(input, cfg);
    if (parsed && (!needsRequestId || parsed.requestId)) return parsed;
    if (!cfg.enabled) return null;
    const reason = input == null ? "missing analytics body" :
      input.consent !== true ? "consent not granted" :
      needsRequestId && parsed ? "missing or invalid request UUID" :
      "invalid SDK context or stream unavailable";
    logDelivery("SKIPPED (" + reason + ")", name, input?.platform);
    return null;
  }
  async function promoQuote(req, quote, plan) {
    const context = conversionContext(req, "promo_quote_success", true);
    const planId = id(stringId(plan?._id));
    const account = id(stringId(req.user?.id));
    if (!context?.requestId || !planId || !account) return false;
    const discount = paise(quote.discount), total = paise(quote.finalAmount);
    if (discount == null || total == null) return false;
    return safe(() => enqueue("promo_quote_success", hash(account, context.requestId), context,
      { plan_id: planId, currency: "INR", discount_amount: discount / 100, final_amount: total / 100 }), 1500);
  }
  async function voucherRedeemed(req, subscription, repeated) {
    if (repeated) return false;
    const context = conversionContext(req, "voucher_redeemed");
    const subscriptionId = id(stringId(subscription?._id));
    const planId = id(stringId(subscription?.plan));
    if (repeated || !context || !subscriptionId || !planId || paise(subscription.amount) !== 0) return false;
    return safe(() => enqueue("voucher_redeemed", subscriptionId, context, { plan_id: planId },
      new Date(subscription.startDate)), 1500);
  }
  async function apiAction(name, input) {
    if (!allowedActions.has(name)) return false;
    const context = parseContext(input, getSettings());
    if (!context?.requestId) return false;
    // No user ID or route value forwarded; UUID per action prevents repeat retries.
    return safe(() => enqueue(name, hash(context.platform, context.identifier, context.requestId),
      context, { source: "server_api" }), 1500);
  }
  async function rememberCheckout(req, payment) {
    const context = conversionContext(req, "api_checkout_created");
    if (!context || !safeOrder(payment?.clientTxnId) || !id(stringId(payment._id))) return false;
    return safe(async () => {
      const { platform, identifier, sessionId } = context;
      await Checkouts.updateOne({ _id: payment.clientTxnId }, { $setOnInsert: {
        _id: payment.clientTxnId, payment: payment._id,
        context: { platform, identifier, ...(sessionId ? { sessionId } : {}) },
        expireAt: new Date(now().getTime() + MAX_EVENT_AGE), needsEnquiry: false,
      } }, { upsert: true, setDefaultsOnInsert: false });
      return true;
    }, 1500);
  }
  async function verifiedPurchase(clientTxnId, evidence, subscription) {
    if (!getSettings().enabled || !safeOrder(clientTxnId)) return false;
    return safe(async () => {
      const order = await Checkouts.findOne({ _id: clientTxnId, expireAt: { $gt: now() } }).select("+context").lean();
      if (!order) return false;
      const payment = await Payments.findOne({ _id: order.payment, clientTxnId }).lean();
      const params = purchaseParams(payment, subscription, evidence);
      if (!params) return false;
      const occurredAt = new Date(payment.paidAt || subscription.startDate);
      const accepted = await enqueue("purchase", clientTxnId, order.context, params, occurredAt);
      if (accepted) await Checkouts.deleteOne({ _id: clientTxnId });
      return accepted;
    }, 1500);
  }
  async function requestEnquiry(clientTxnId) {
    if (!getSettings().enabled || !safeOrder(clientTxnId)) return false;
    return safe(async () => {
      await Checkouts.updateOne({ _id: clientTxnId, needsEnquiry: { $ne: true }, expireAt: { $gt: now() } },
        { $set: { needsEnquiry: true, nextEnquiryAt: now() } });
      return true;
    }, 1500);
  }
  // Only previously completed classic callbacks with a saved, consented order
  // are enquired. No payment creation or subscription mutation occurs here.
  async function reconcileOne() {
    const at = now();
    const order = await Checkouts.findOneAndUpdate(
      { needsEnquiry: true, nextEnquiryAt: { $lte: at }, expireAt: { $gt: at }, enquiryAttempts: { $lt: 5 } },
      { $inc: { enquiryAttempts: 1 }, $set: { nextEnquiryAt: new Date(at.getTime() + 5 * 60000) } },
      { returnDocument: "after", sort: { nextEnquiryAt: 1 } }
    ).lean();
    if (!order) return false;
    try {
      const payment = await Payments.findOne({ _id: order.payment, clientTxnId: order._id }).lean();
      const sub = payment && await Subscriptions.findOne({
        subscriptionId: order._id, user: payment.user, plan: payment.plan,
      }).lean();
      if (!sub) return false;
      const evidence = await enquire(order._id);
      return await verifiedPurchase(order._id, evidence, sub);
    } catch { warn(); return false; }
  }
  async function dispatchOne() {
    const cfg = getSettings();
    if (!cfg.enabled) return false;
    const streams = Object.keys(cfg.streams).filter(key => cfg.streams[key].ready);
    if (!streams.length) return false;
    const at = now();
    const freshSince = new Date(at.getTime() - MAX_EVENT_AGE);
    // An abandoned dispatch is ambiguous: DO NOT automatically retry and duplicate GA conversions.
    await Events.updateMany({ status: "dispatching", claimedAt: { $lt: new Date(at.getTime() - 5 * 60000) } },
      { $set: { status: "uncertain", reason: "interrupted", finishedAt: at }, $unset: { context: "", params: "" } });
    await Events.updateMany({ status: "queued", occurredAt: { $lte: freshSince } },
      { $set: { status: "expired", reason: "too_old", finishedAt: at }, $unset: { context: "", params: "" } });
    const event = await Events.findOneAndUpdate(
      { status: "queued", occurredAt: { $gt: freshSince }, stream: { $in: streams } },
      { $set: { status: "dispatching", claimedAt: at } },
      { returnDocument: "after", sort: { occurredAt: 1 } }
    ).select("+context +params").lean();
    if (!event) return false;
    let status = "uncertain", reason = "transport", httpStatus, paramNames;
    try {
      const stream = cfg.streams[event.stream];
      const endpoint = new URL("https://www.google-analytics.com/mp/collect");
      endpoint.searchParams.set(event.stream === "web" ? "measurement_id" : "firebase_app_id", stream.id);
      endpoint.searchParams.set("api_secret", stream.secret);
      const payload = buildPayload(event);
      paramNames = Object.keys(payload.events[0].params);
      const response = await transport(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(5000),
      });
      httpStatus = response.status;
      // 2xx is transport acknowledgment, not proof of appearance in GA reports.
      if (response.ok) { status = "accepted"; reason = "http_2xx"; }
      else reason = "http_non_2xx";
    } catch { /* Uncertain outcome; never include URL/error text in logs. */ }
    logDelivery(status === "accepted" ? "HTTP ACCEPTED" :
      reason === "http_non_2xx" ? "DELIVERY UNCERTAIN (non-2xx)" : "DELIVERY UNCERTAIN (network/timeout)",
      event.name, event.stream, httpStatus, paramNames);
    await Events.updateOne({ _id: event._id, status: "dispatching" },
      { $set: { status, reason, finishedAt: now() }, $unset: { context: "", params: "" } });
    return true;
  }
  async function tick() {
    const config = getSettings();
    if (!config.enabled || !Object.values(config.streams).some(stream => stream.ready)) return false;
    return safe(async () => {
      await reconcileOne();
      for (let i = 0; i < 20; i++) if (!await dispatchOne()) break;
      return true;
    });
  }
  return { promoQuote, voucherRedeemed, apiAction, rememberCheckout, verifiedPurchase, requestEnquiry,
    dispatchOne, reconcileOne, tick };
}
const service = createService();
function startWorker() {
  const cfg = settings();
  if (cfg.logEvents) console.info("[GA4] " + (cfg.enabled ? "Server tracking enabled" : "Server tracking disabled") +
    " | WEB " + (cfg.streams.web.ready ? "READY" : "NOT CONFIGURED") +
    " | ANDROID " + (cfg.streams.android.ready ? "READY" : "NOT CONFIGURED"));
  if (!cfg.enabled) return () => {};
  let running = false;
  const execute = async () => {
    if (running) return;
    running = true;
    try { await service.tick(); } finally { running = false; }
  };
  const timer = setInterval(execute, 30000);
  timer.unref();
  void execute();
  return () => clearInterval(timer);
}
module.exports = { ...service, settings, parseContext, paise, gatewayAmount, purchaseParams, buildPayload,
  createService, startWorker, MAX_EVENT_AGE };
