const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const express = require("express");
const { settings, parseContext, paise, gatewayAmount, purchaseParams, buildPayload, createService } = require("../services/analytics.service");
const { makeSummary } = require("../controllers/admin/analytics.controller");
const { isAdmin } = require("../middlewares/admin.middleware");

const env = { GA4_ENABLED: "true", GA4_WEB_API_SECRET: "web-fixture-secret", GA4_ANDROID_API_SECRET: "android-fixture-secret" };
const cfg = settings(env);
const planId = "65a000000000000000000001", userId = "65a000000000000000000002";
const orderId = "TXN_1234_ABC";
const payment = { _id: "65a000000000000000000003", user: userId, plan: planId, clientTxnId: orderId,
  merchantTxnId: orderId, amount: 79.99, currency: "INR", promoId: "65a000000000000000000004", paidAt: new Date("2026-12-22T05:00:00Z") };
const subscription = { _id: "65a000000000000000000005", user: userId, plan: planId,
  subscriptionId: orderId, amount: payment.amount, currency: "INR", startDate: payment.paidAt };
const evidence = { status: "SUCCESS", statusCode: "0000", paidAmount: "79.99", clientTxnId: orderId, udf1: planId, udf2: userId };
const web = { platform: "web", consent: true, clientId: "1234567890.1234567890", sessionId: 12345, requestId: "253d29e8-398b-49fc-a4e1-188890467a22" };
const android = { platform: "android", consent: true, appInstanceId: "0123456789abcdef0123456789abcdef", sessionId: 12345 };
const clock = new Date("2026-12-22T06:00:00Z");

test("analytics is disabled by default; invalid context and absent consent are skipped", () => {
  assert.equal(settings({}).enabled, false);
  assert.equal(parseContext(web, settings({ GA4_ENABLED: "true" })), null);
  for (const input of [null, [], {}, {...web, consent: 1}, {...web, consent: false}, {...web, platform: "ios"}, {...web, clientId: "person@example.com"}, {...android, appInstanceId: userId}]) assert.equal(parseContext(input,cfg), null);
  assert.deepEqual(parseContext({...web, email:"private@example.com", rawPromo:"PRIVATE"},cfg),
    { platform: "web", identifier:web.clientId, sessionId:12345, requestId:web.requestId });
  assert.equal(parseContext(android,cfg).identifier,android.appInstanceId);
});

test("strict money and gateway status do not count fake, malformed or mismatched payments", () => {
  for (const value of ["10oops", true, null, Infinity, "1.123", "-5", {}, ""]) assert.equal(paise(value), null);
  for (const e of [{status:"FAILED",statusCode:"0000",paidAmount:79.99},
    {status:"PENDING",paidAmount:79.99},{status:"SUCCESS",paidAmount:0},
    {status:"SUCCESS",paidAmount:"79.99bad"},{status:"SUCCESS",amountPaise:79.99},
    {status:"SUCCESS",paidAmount:79.99,currency:"USD"}]) assert.equal(gatewayAmount(e),null);
  assert.equal(gatewayAmount({status:"SUCCESS",amountPaise:"7999"}),7999);
  const p = purchaseParams(payment, subscription, evidence);
  assert.equal(p.value,79.99); assert.equal(p.currency,"INR"); assert.equal(p.promo_used,1);
  assert.equal(p.items[0].item_id,planId); assert.notEqual(p.transaction_id,orderId);
  assert.equal(p.transaction_id,purchaseParams(payment,subscription,evidence).transaction_id);
  for (const [pmt,sub,ev] of [[payment,{...subscription, voucherCode:"secret"},evidence],
    [payment,{...subscription, amount:0},evidence], [payment,subscription,{...evidence,paidAmount:10}],
    [payment,{...subscription,user:planId},evidence],[payment,{...subscription,subscriptionId:"other"},evidence],
    [payment,subscription,{...evidence,udf1:userId}], [payment,subscription,{...evidence,clientTxnId:"other"}],
    [{...payment,currency:"USD"},subscription,evidence]]) assert.equal(purchaseParams(pmt,sub,ev), null);
});

function fixture(options = {}) {
  const events = new Map(), checkouts = new Map(), sends = [];
  const query = value => ({ select: () => ({ lean: async () => value }), lean: async () => value });
  const Events = {
    async updateOne(q, u) {
      if (u.$setOnInsert) { if (events.has(q._id)) return {upsertedCount:0}; events.set(q._id, structuredClone(u.$setOnInsert)); return {upsertedCount:1}; }
      const row=events.get(q._id); if (row && (!q.status || q.status===row.status)) {
        Object.assign(row,u.$set); Object.keys(u.$unset||{}).forEach(k=>delete row[k]);
      }
    },
    async updateMany(q,u) {
      for(const row of events.values()) if(row.status===q.status &&
        (q.claimedAt ? row.claimedAt<q.claimedAt.$lt : row.occurredAt<=q.occurredAt.$lte)) {
        Object.assign(row,u.$set); Object.keys(u.$unset||{}).forEach(k=>delete row[k]);
      }
    },
    findOneAndUpdate(q,u) {
      const row=[...events.values()].find(e=>e.status===q.status && e.occurredAt>q.occurredAt.$gt && q.stream.$in.includes(e.stream));
      if(row) Object.assign(row,u.$set);
      return query(row && structuredClone(row));
    },
  };
  const Checkouts = {
    async updateOne(q,u) {
      if(u.$setOnInsert) {if(!checkouts.has(q._id)) checkouts.set(q._id,structuredClone(u.$setOnInsert));}
      else if(checkouts.has(q._id)) Object.assign(checkouts.get(q._id),u.$set);
    },
    findOne(q) { const row=checkouts.get(q._id); return query(row && row.expireAt>q.expireAt.$gt ? row : null); },
    findOneAndUpdate() {return query(null);},
    async deleteOne(q) { checkouts.delete(q._id); },
  };
  const svc=createService({Events,Checkouts,Payments:{findOne:()=>query(payment)},
    Subscriptions:{findOne:()=>query(subscription)},now:()=>clock,getSettings:()=>cfg,
    warn:()=>{}, logger:()=>{}, transport:async(url,opts)=>{
      sends.push({url:String(url), payload:JSON.parse(opts.body)});
      if(options.fail) throw Error("NETWORK");
      return {ok: true, status: 204};
    }, ...options.dependencies});
  return {svc,events,checkouts,sends};
}

test("duplicate concurrent promo requests, signed webhook/verify purchase and voucher retry only create one event each", async () => {
  const {svc,events,checkouts,sends}=fixture();
  const req={body:{analytics:web},user:{id:userId}};
  await Promise.all([svc.rememberCheckout(req,payment),svc.rememberCheckout(req,payment)]);
  assert.equal(checkouts.size,1);
  const results=await Promise.all([svc.verifiedPurchase(orderId,evidence,subscription),svc.verifiedPurchase(orderId,evidence,subscription)]);
  assert.ok(results.some(Boolean));
  assert.equal(checkouts.size,0);
  const quote={discount:20,finalAmount:79.99};
  await Promise.all([svc.promoQuote(req,quote,{_id:planId}),svc.promoQuote(req,quote,{_id:planId})]);
  const voucher={...subscription, amount:0, voucherCode:"MUST_NOT_SEND"};
  const aReq={body:{analytics:android},user:{id:userId}};
  await svc.voucherRedeemed(aReq,voucher,false);
  await svc.voucherRedeemed(aReq,voucher,true);
  assert.equal(events.size,3);
  // Parallel workers claim atomically (Mongo findOneAndUpdate mocked atomically here).
  await Promise.all([svc.dispatchOne(),svc.dispatchOne(),svc.dispatchOne(),svc.dispatchOne()]);
  assert.equal(sends.length,3);
  assert.equal([...events.values()].every(e=>e.status==="accepted" && !e.context && !e.params),true);
  const purchase=sends.find(s=>s.payload.events[0].name==="purchase");
  assert.match(purchase.url,/measurement_id=G-6GY2TN93JV/);
  assert.equal(purchase.payload.client_id,web.clientId);
  const mobile=sends.find(s=>s.payload.events[0].name==="voucher_redeemed");
  assert.match(mobile.url,/firebase_app_id=/); assert.equal(mobile.payload.app_instance_id,android.appInstanceId);
  assert.equal(mobile.payload.events[0].params.value,undefined);
  assert.equal(sends.some(s=>JSON.stringify(s.payload).includes("MUST_NOT_SEND")),false);
  assert.equal(sends.some(s=>JSON.stringify(s.payload).includes(userId)),false);
  assert.equal(purchase.payload.consent.ad_user_data,"DENIED");
});

test("no analytics when invalid, stale, no consent, unverified or amount mismatched", async()=>{
  const {svc,events}=fixture();
  const invalid={body:{analytics:{...web,consent:false}},user:{id:userId}};
  assert.equal(await svc.rememberCheckout(invalid,payment),false);
  assert.equal(await svc.verifiedPurchase(orderId,evidence,subscription),false);
  const req={body:{analytics:web},user:{id:userId}};
  await svc.rememberCheckout(req,payment);
  assert.equal(await svc.verifiedPurchase(orderId,{...evidence,paidAmount:22},subscription),false);
  assert.equal(await svc.voucherRedeemed(req,{...subscription,amount:0,startDate:new Date(clock-3*86400000)},false),false);
  assert.equal(events.size,0);
});

test("transport timeout is reported uncertain and never resent", async()=>{
  const {svc,events,sends}=fixture({fail:true});
  await svc.promoQuote({body:{analytics:web},user:{id:userId}},{discount:20,finalAmount:79.99},{_id:planId});
  assert.equal(await svc.dispatchOne(),true);
  assert.equal(await svc.dispatchOne(),false);
  assert.equal(sends.length,1);
  assert.equal([...events.values()][0].status,"uncertain");
  assert.equal([...events.values()][0].context,undefined);
});
test("database errors do not throw into the business API", async()=>{
  const {svc}=fixture({dependencies:{Checkouts:{updateOne:async()=>{throw Error("DB");}}}});
  assert.equal(await svc.rememberCheckout({body:{analytics:web}},payment),false);
});

function res() { return { code:200,status(n){this.code=n;return this;},json(body){this.body=body;return this;} }; }
test("admin summary uses real DB aggregates, exposes no secrets and validates ranges", async()=>{
  const handler=makeSummary({Payments:{aggregate:p=>({option:async()=>{assert.equal(p[0].$match.status,"success");return [{payments:2,revenuePaise:15998,promoPayments:1}];}})},
    Vouchers:{countDocuments:q=>({maxTimeMS:async()=>{assert.equal(q.isUsed,true);return 3;}})},
    Events:{aggregate:()=>({option:async()=>[{_id:{name:"purchase",stream:"web",status:"accepted"},count:1}]})},
    config:()=>cfg,now:()=>clock});
  const output=res();await handler({query:{days:"30"}},output);
  assert.equal(output.body.business.recordedRevenue,159.98); assert.equal(output.body.business.redeemedVouchers,3);
  assert.equal(output.body.delivery.streams.web,true); assert.equal(JSON.stringify(output.body).includes("fixture-secret"),false);
  const bad=res();await handler({query:{days:"999"}},bad);assert.equal(bad.code,400);
  const failed=res();await makeSummary({Payments:{aggregate(){throw Error("DB");}}})({query:{}},failed);assert.equal(failed.code,503);
});

test("admin analytics HTTP route rejects anonymous and USER JWT", async()=>{
  const previous=process.env.JWT_SECRET;process.env.JWT_SECRET="analytics-unit-test-secret";
  const app=express();app.get("/api/admin/analytics/summary",isAdmin,(_req,r)=>r.json({success:true}));
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  try {
    const url="http://127.0.0.1:"+server.address().port+"/api/admin/analytics/summary";
    assert.equal((await fetch(url)).status,401);
    for(const [role,status] of [["USER",403],["ADMIN",200]]) {
      const token=jwt.sign({id:userId,role},process.env.JWT_SECRET);
      assert.equal((await fetch(url,{headers:{Authorization:"Bearer "+token}})).status,status);
    }
  } finally {await new Promise(resolve=>server.close(resolve)); if(previous===undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET=previous;}
});


test("expanded API events are allowlisted and deduplicated without sensitive parameters", async () => {
  const {svc,events,sends}=fixture();
  const input={...web, email:"private@example.com", code:"SECRET", url:"https://invalid.example/?token=PRIVATE"};
  await Promise.all([svc.apiAction("api_search_results",input), svc.apiAction("api_search_results",input)]);
  assert.equal(events.size,1);
  assert.equal(await svc.apiAction("purchase",input),false);
  assert.equal(await svc.apiAction("arbitrary_event",input),false);
  assert.equal(await svc.apiAction("api_profile_updated",{...input, consent:false}),false);
  assert.equal(await svc.apiAction("api_profile_updated",{...input,requestId:null}),false);
  await svc.dispatchOne();
  const payload=sends[0].payload;
  assert.equal(payload.events[0].name,"api_search_results");
  assert.equal(payload.events[0].params.source,"server_api");
  assert.doesNotMatch(JSON.stringify(payload),/private@example|SECRET|PRIVATE|invalid.example/);
});

test("route allowlist excludes admin, polling, raw sensitive URLs and payment conversions", () => {
  const {matchAction,actionNames}=require("../services/analyticsActions");
  const Event=require("../models/analyticsEvent.model");
  for(const name of actionNames) {
    assert.ok(Event.schema.path("name").enumValues.includes(name));
    assert.match(name,/^api_[a-z_]{1,35}$/);
  }
  assert.equal(matchAction("GET","/api/content/search"),"api_search_results");
  assert.equal(matchAction("POST","/api/auth/send-otp"),"api_otp_requested");
  assert.equal(matchAction("GET","/api/movies/"+planId),"api_content_detail_loaded");
  assert.equal(matchAction("POST","/api/interaction/toggle/like/movie/"+planId),"api_like_toggled");
  assert.equal(matchAction("POST","/api/ai-reels/"+planId+"/complete"),"api_reel_completion_saved");
  for(const [method,path] of [["GET","/api/admin/content"],["POST","/api/payment/webhook"],["POST","/api/promo/apply"],
    ["POST","/api/voucher/redeem"],["GET","/api/notifications/unread-count"],["POST","/api/watch-progress/progress"],
    ["POST","/api/auth/send-otp/extra"],["GET","/api/content/search?q=private"],["DELETE","/api/user/delete-account-request"]])
    assert.equal(matchAction(method,path),null);
});

test("actual express response tracks opted-in successful API actions only", async () => {
  const {makeAnalyticsActivity}=require("../middlewares/analyticsActivity.middleware");
  const calls=[];
  const app=express();
  app.use(makeAnalyticsActivity({service:{settings:()=>cfg,apiAction:async(...args)=>calls.push(args)}}));
  app.get("/api/content/search", (req,res)=> {
    if(req.query.mode==="fail") return res.status(400).json({success:false});
    if(req.query.mode==="softfail") return res.json({success:false});
    return res.json({success:true, results:[]});
  });
  const server=app.listen(0,"127.0.0.1");
  try {
    await new Promise(resolve => server.once("listening",resolve));
    const base="http://127.0.0.1:"+server.address().port+"/api/content/search";
    const headers={"X-Analytics-Context":JSON.stringify(web)};
    const good=await fetch(base,{headers});
    assert.deepEqual(await good.json(),{success:true,results:[]});
    await fetch(base+"?mode=fail",{headers});
    await fetch(base+"?mode=softfail",{headers});
    await fetch(base);
    await fetch(base,{headers:{"X-Analytics-Context":"malformed"}});
    await fetch(base,{headers:{"X-Analytics-Context":JSON.stringify({...web, consent:false})}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],"api_search_results");
  } finally { await new Promise(resolve=>server.close(resolve)); }
});


test("terminal GA4 logs show queue and HTTP delivery once and do not disclose private values", async () => {
  const logs=[];
  const {svc}=fixture({dependencies:{logger:line=>logs.push(line)}});
  const context={...web,email:"private@example.com",token:"private-token",rawCode:"secret-code"};
  assert.equal(await svc.apiAction("api_search_results",context),true);
  assert.equal(await svc.apiAction("api_search_results",context),true);
  assert.equal(await svc.dispatchOne(),true);
  assert.equal(await svc.dispatchOne(),false);
  assert.equal(logs.length,2);
  assert.match(logs[0],/QUEUED.*WEB.*api_search_results/);
  assert.match(logs[1],/HTTP ACCEPTED.*WEB.*api_search_results.*HTTP 204/);
  assert.doesNotMatch(logs.join(" "),/private@example|private-token|secret-code|1234567890|fixture-secret|https:/);
});

test("terminal logs mark network and HTTP failure uncertain and logging may be disabled",async()=>{
  const logs=[];
  const {svc}=fixture({fail:true,dependencies:{logger:line=>logs.push(line)}});
  await svc.apiAction("api_search_results",web);
  await svc.dispatchOne();
  assert.match(logs[1],/DELIVERY UNCERTAIN \(network\/timeout\)/);
  const other=fixture({dependencies:{logger:line=>logs.push(line),transport:async()=>({ok:false,status:503})}});
  await other.svc.apiAction("api_search_results",web);
  await other.svc.dispatchOne();
  assert.match(logs[3],/DELIVERY UNCERTAIN \(non-2xx\).*HTTP 503/);
  const quiet=fixture({dependencies:{getSettings:()=>({...cfg,logEvents:false}),logger:line=>logs.push(line)}});
  await quiet.svc.apiAction("api_search_results",web);
  await quiet.svc.dispatchOne();
  assert.equal(logs.length,4);
});


test("successful user API with missing context shows a clear skip reason; no fake events or PII", async () => {
  const {makeAnalyticsActivity}=require("../middlewares/analyticsActivity.middleware");
  const calls=[], logs=[];
  const app=express();
  app.use(express.json());
  app.use(makeAnalyticsActivity({service:{settings:()=>cfg,apiAction:async(...args)=>{calls.push(args);return true;}},logger:line=>logs.push(line)}));
  app.post("/api/auth/send-otp",(req,res)=>res.json({success:true,otp:"1234"}));
  const server=app.listen(0,"127.0.0.1");
  try {
    await new Promise(resolve=>server.once("listening",resolve));
    const url="http://127.0.0.1:"+server.address().port+"/api/auth/send-otp";
    const post=body=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    await post({phone:"private-phone"});
    await post({phone:"private-phone"});
    await post({analytics:{...web,consent:false}});
    await post({analytics:{...web,requestId:"bad"}});
    await post({analytics:web});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],"api_otp_requested");
    assert.equal(logs.length,3);
    assert.match(logs[0],/SKIPPED.*missing X-Analytics-Context/);
    assert.match(logs[1],/consent not granted/);
    assert.match(logs[2],/invalid request UUID/);
    assert.doesNotMatch(logs.join(" "),/private-phone|1234|1234567890/);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});


test("API trace records all requests with route templates, timing and actual analytics context, without secrets",async()=>{
 const {makeApiTrace}=require("../middlewares/apiTrace.middleware");
 const {makeAnalyticsActivity}=require("../middlewares/analyticsActivity.middleware");
 const logs=[], app=express();
 app.use(makeApiTrace({logger:l=>logs.push(l),getSettings:()=>cfg,enabled:()=>true}));
 app.use(express.json());
 app.use(makeAnalyticsActivity({service:{settings:()=>cfg,apiAction:async()=>true},logger:()=>{}}));
 const movies=express.Router();
 movies.get("/:id",(req,res)=>res.json({success:true}));
 app.use("/api/movies",movies);
 app.get("/api/admin/analytics/summary",(req,res)=>res.status(403).json({success:false}));
 app.get("/api/notifications/unread-count",(req,res)=>res.json({success:true}));
 const server=app.listen(0,"127.0.0.1");
 try {
  await new Promise(r=>server.once("listening",r));
  const base="http://127.0.0.1:"+server.address().port;
  await fetch(base+"/api/movies/"+planId+"?token=PRIVATE",{headers:{"X-Analytics-Context":JSON.stringify(web)}});
  await fetch(base+"/api/admin/analytics/summary");
  await fetch(base+"/api/notifications/unread-count");
  await fetch(base+"/api/unknown/private-email@example.com");
  await new Promise(r=>setImmediate(r));
  assert.equal(logs.length,4);
  assert.match(logs[0],/WEB.*GET \/api\/movies\/:id.*HTTP 200.*GA4 context=valid.*api_content_detail_loaded.*eligible/);
  assert.match(logs[1],/ADMIN.*GET \/api\/admin\/analytics\/summary.*HTTP 403.*not tracked/);
  assert.match(logs[2],/GET \/api\/notifications\/unread-count.*HTTP 200.*not tracked/);
  assert.match(logs[3],/\/api\/<unmatched>.*HTTP 404/);
  assert.doesNotMatch(logs.join(" "),/PRIVATE|private-email|1234567890|65a000000000000000000001/);
 } finally {await new Promise(r=>server.close(r));}
});
