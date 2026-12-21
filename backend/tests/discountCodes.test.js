const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Promo = require("../models/promocode.model");
const Plans = require("../models/plan.model");
const { normalizeCode, offerAmount, reservePromo, finishPromoOrder, releasePromo } = require("../services/discountCodes.service");
const { parseExpiry, payload } = require("../controllers/admin/discountCodes.controller");
const { claimVoucher } = require("../controllers/voucher.controller");

const plan = { _id: "65a000000000000000000001", price: 99.99, duration: 7, isActive: true };
const promo = { _id: "code-id", code: "HELLO20", isActive: true, discountType: "percentage", discountValue: 20, maxUses: 2, usedCount: 0 };
const reply = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test("quotes compute in paise and reject invalid, inactive or out-of-scope offers", () => {
  assert.equal(normalizeCode(" hello20 "), "HELLO20");
  assert.throws(() => normalizeCode("one two"));
  assert.deepEqual(offerAmount(promo, plan), { originalPrice: 99.99, discount: 20, finalAmount: 79.99 });
  assert.deepEqual(offerAmount({ ...promo, discountType: "flat", discountValue: 10.1 }, plan), { originalPrice: 99.99, discount: 10.1, finalAmount: 89.89 });
  assert.throws(() => offerAmount({ ...promo, discountValue: 100 }, plan), /voucher/);
  assert.throws(() => offerAmount({ ...promo, applicablePlans: ["different"] }, plan), /not valid/);
  assert.throws(() => offerAmount({ ...promo, expiryDate: new Date(0) }, plan), /expired/);
  assert.throws(() => offerAmount({ ...promo, isActive: false }, plan), /inactive/);
  assert.throws(() => offerAmount({ ...promo, reservedOrders: ["a", "b"] }, plan), /limit/);
});

test("admin payload restricts writable fields and validates plans, date, percent cap and counts", async (t) => {
  t.mock.method(Plans, "countDocuments", async (query) => query._id.$in.includes(plan._id) ? 1 : 0);
  const row = await payload({
    code: "hello20", discountType: "percentage", discountValue: 20, maxUses: 3,
    expiryDate: "2027-01-01", applicablePlans: [plan._id, plan._id], usedCount: 900, reservedOrders: ["fake"],
  }, true);
  assert.equal(row.code, "HELLO20");
  assert.deepEqual(row.applicablePlans, [plan._id]);
  assert.equal(row.expiryDate.toISOString(), "2027-01-01T18:29:59.999Z");
  assert.equal(row.usedCount, undefined); assert.equal(row.reservedOrders, undefined);
  assert.throws(() => parseExpiry("2027-02-31"));
  await assert.rejects(payload({ discountValue: 101 }, true, promo), /between/);
  await assert.rejects(payload({ maxUses: 1.5 }, true, promo), /whole number/);
  t.mock.method(Plans, "findOne", ({ _id }) => ({ select: () => ({ lean: async () => _id === plan._id ? plan : null }) }));
  await assert.rejects(payload({ plan: "65a000000000000000000009" }, false, { plan: plan._id }), /active/);
  const voucherPayload = await payload({ code: "GIFT25", plan: plan._id, validityDays: 25 }, false);
  assert.equal(voucherPayload.plan, plan._id);
  assert.equal(voucherPayload.validityDays, undefined);
});

test("one remaining promo slot is reserved once and settlement retries do not double-count", async (t) => {
  const state = { reserved: new Set(["old"]), settled: new Set(), used: 0 };
  t.mock.method(Promo, "updateOne", async (query, update) => {
    assert.equal(query._id, promo._id);
    if (update.$addToSet?.reservedOrders) {
      assert.ok(query.$expr.$lt); assert.equal(query.discountValue, promo.discountValue);
      if (state.used + state.reserved.size >= promo.maxUses) return { modifiedCount: 0 };
      state.reserved.add(update.$addToSet.reservedOrders);
    }
    if (update.$addToSet?.settledOrders) {
      const order = update.$addToSet.settledOrders;
      assert.equal(query.settledOrders.$ne, order);
      if (state.settled.has(order)) return { modifiedCount: 0 };
      state.settled.add(order); state.used += update.$inc.usedCount;
    }
    if (update.$pull) state.reserved.delete(update.$pull.reservedOrders);
    return { modifiedCount: 1 };
  });
  const outcomes = await Promise.allSettled([reservePromo(promo, plan, "a"), reservePromo(promo, plan, "b")]);
  assert.equal(outcomes.filter(r => r.status === "fulfilled").length, 1);
  const order = { promoId: promo._id, clientTxnId: "a", amount: 79.99 };
  await assert.rejects(finishPromoOrder(order, 78.00), /did not match/);
  await Promise.all([finishPromoOrder(order, 79.99), finishPromoOrder(order, 79.99)]);
  assert.equal(state.used, 1);
  assert.deepEqual([...state.reserved], ["old"]);
  await releasePromo(promo._id, "old");
  await reservePromo(promo, plan, "c");
  assert.deepEqual([...state.reserved], ["c"]);
});

function voucherFixture({ conflict = false, expired = false, rollback = false } = {}) {
  let voucher = { _id: "vc", plan: plan._id, code: "GIFT25", isUsed: false, isActive: true, validityDays: 25,
    expiryDate: expired ? new Date("2025-01-01") : null };
  let subscriptions = conflict ? [{_id:"already", user:"u", status:"active", endDate:new Date("2028-01-01")}] : [];
  const clock = new Date("2026-12-21T07:00:00Z");
  let queue = Promise.resolve();
  const docs = result => ({ session: async (session) => { assert.equal(session, "testSession"); return result(); } });
  const deps = {
    now: () => clock,
    connection: { transaction(fn) {
      const job = queue.then(async () => {
        const old = { ...voucher }, list = [...subscriptions];
        try { return await fn("testSession"); }
        catch (err) { voucher = old; subscriptions = list; throw err; }
      });
      queue = job.catch(() => {});
      return job;
    }},
    Users: { async updateOne(query, change, opts) {
      assert.ok(query._id); assert.equal(change.$inc.voucherRedemptionVersion, 1);
      assert.equal(opts.session, "testSession");return { matchedCount: 1 };
    }},
    Vouchers: {
      findOne: () => docs(() => voucher),
      async updateOne(query, change, opts) {
        assert.equal(opts.session, "testSession"); assert.deepEqual(query.isUsed, {$ne:true});
        if (rollback || voucher.isUsed) return { modifiedCount: 0 };
        Object.assign(voucher, change.$set);return { modifiedCount: 1 };
      },
    },
    Plans: { findOne: () => docs(() => plan) },
    Subscriptions: {
      findOne: (query) => docs(() => subscriptions.find(s => s.user === query.user && (!query._id || query._id === s._id))),
      async create([grant], opts) {
        assert.equal(opts.session, "testSession");
        const created = { ...grant, _id:"grant-"+subscriptions.length };subscriptions.push(created);return [created];
      },
    },
  };
  return { deps, clock, check: () => ({ voucher, subscriptions }) };
}

test("single-use voucher grants zero-price access, retries safely, and rejects a second claimant", async () => {
  const { deps, clock, check } = voucherFixture();
  const attempts = await Promise.allSettled([claimVoucher({code:"GIFT25",userId:"u"},deps),claimVoucher({code:"GIFT25",userId:"other"},deps)]);
  assert.equal(attempts[0].status, "fulfilled");assert.equal(attempts[1].status, "rejected");
  const again = await claimVoucher({code:"GIFT25",userId:"u"},deps);
  assert.equal(again.repeated, true);
  assert.equal(again.subscription.amount, 0);
  assert.equal(+again.subscription.endDate - +clock, 7*86400000);
  assert.equal(check().subscriptions.length, 1);assert.equal(check().voucher.usedBy, "u"); assert.equal(check().voucher.validityDays, 7);
});

test("invalid plan duration cannot consume a voucher", async () => {
  const { deps, check } = voucherFixture();
  deps.Plans.findOne = () => ({ session: async () => ({ ...plan, duration: 0 }) });
  await assert.rejects(claimVoucher({code:"GIFT25",userId:"u"},deps), /invalid duration/);
  assert.equal(check().voucher.isUsed,false);assert.equal(check().subscriptions.length,0);
});

test("voucher rollback does not consume the code or leave a partial grant", async () => {
  const {deps,check} = voucherFixture({rollback:true});
  await assert.rejects(claimVoucher({code:"GIFT25",userId:"u"},deps), /no longer available/);
  assert.equal(check().voucher.isUsed,false);assert.equal(check().subscriptions.length,0);
  for (const [flag, reason] of [["expired",/expired/],["conflict",/active subscription/]]) {
    const state=voucherFixture({[flag]:true});
    await assert.rejects(claimVoucher({code:"GIFT25",userId:"u"},state.deps),reason);
    assert.equal(state.check().voucher.isUsed,false);
  }
});

test("paid access cannot be granted by the legacy direct-subscribe handler", async (t) => {
  t.mock.method(Plans, "findOne", async () => plan);
  const res = reply();
  await require("../controllers/subscription.controller").verifySubscription({user:{id:"u"},body:{planId: plan._id,promoCode:"HELLO20"}},res);
  assert.equal(res.code,409);assert.equal(res.body.code,"CHECKOUT_REQUIRED");
});


test("checkout reserves only a valid promo, stores the discounted order and releases an abandoned setup", async (t) => {
  const config = require("../config/sabpaisa");
  const original = config.SABPAISA_CONFIG;
  config.SABPAISA_CONFIG = { apiKey:"fixture", secretKey:"fixture", returnUrl:"http://127.0.0.1/done", merchantId:"test" };
  t.after(() => { config.SABPAISA_CONFIG = original; });
  t.mock.method(config, "isConfigured", () => true);
  t.mock.method(config, "formatTransDate", () => "fixture-date");
  let gatewayCalls = 0, gatewayFail = false, pending = null, released = 0, offer = { ...promo };
  t.mock.method(config, "createPG3Payment", async ({amountInRupees}) => {
    gatewayCalls++;
    assert.equal(amountInRupees,79.99);
    if (gatewayFail) throw new Error("isolated gateway rejection");
    return { checkoutUrl:"http://127.0.0.1/fixture", paymentId:"fixture-order", clientSecret:"fixture-session" };
  });
  t.mock.method(Promo,"findOne",()=>({lean:async()=>offer}));
  t.mock.method(Promo,"updateOne",async (_query,update)=>{
    if (update.$pull) released++;
    return {modifiedCount:1};
  });
  t.mock.method(Plans,"findById",async()=>plan);
  t.mock.method(require("../models/user.model"),"findById",async()=>({name:"Local fixture",email:"fixture@example.test",phone:"9811122233"}));
  t.mock.method(require("../models/payment.model"),"create",async (payload)=>{pending=payload;return {_id:"local"};});
  const { initiatePayment }=require("../controllers/payment.controller");
  const request={body:{planId:plan._id,promoCode:"hello20"},user:{id:"fixture-user"}};
  const ok=reply();await initiatePayment(request,ok);
  assert.equal(ok.code,200);assert.equal(ok.body.finalAmount,79.99);
  assert.equal(pending.promoId,promo._id);assert.equal(pending.promoCode,"HELLO20");assert.equal(pending.amount,79.99);
  assert.equal(released,0);
  gatewayFail=true;
  const failed=reply();await initiatePayment(request,failed);
  assert.equal(failed.code,502);assert.equal(released,1);
  offer={...promo,applicablePlans:["other-plan"]};
  const wrongPlan=reply();await initiatePayment(request,wrongPlan);
  assert.equal(wrongPlan.code,400);assert.equal(gatewayCalls,2);
});

