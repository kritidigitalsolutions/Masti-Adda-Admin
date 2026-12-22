const test = require("node:test");
const assert = require("node:assert/strict");
const { promoUsage, voucherUsage, loadPromoUsage, loadVoucherUsage } = require("../services/offerUsage.service");
const { makeAdminOffers } = require("../controllers/admin/discountCodes.controller");
const Promo = require("../models/promocode.model");
const Voucher = require("../models/voucher.model");
const Plan = require("../models/plan.model");
const id = "65a000000000000000000001", user = "65a000000000000000000002", sub = "65a000000000000000000003";
const createdAt = new Date("2026-12-22T04:00:00Z");
const res = () => ({ code: 200, status(n){this.code=n;return this;}, json(body){this.body=body;return this;} });
test("a fresh promo has zero confirmed claims even with stale legacy counter, and holds are not claims",()=>{
 assert.deepEqual(promoUsage({usedCount:0,maxUses:10,reservedOrders:[]},0),{confirmedClaims:0,reservedCount:0,usageNeedsReview:false,remainingUses:10,checkoutAvailable:10});
 assert.deepEqual(promoUsage({usedCount:4,maxUses:10,reservedOrders:[]},0),{confirmedClaims:0,reservedCount:0,usageNeedsReview:true,remainingUses:null,checkoutAvailable:null});
 assert.deepEqual(promoUsage({usedCount:0,maxUses:10,reservedOrders:["one","two"]},0),{confirmedClaims:0,reservedCount:2,usageNeedsReview:false,remainingUses:10,checkoutAvailable:8});
 assert.equal(promoUsage({usedCount:1,maxUses:10,reservedOrders:[]},1).confirmedClaims,1);
});
test("only a matching zero-cost subscription confirms a claimed voucher; stale flag is reviewed, not counted",()=>{
 const fresh={code:"VOUCHER",isUsed:false,createdAt};
 assert.deepEqual(voucherUsage(fresh,[]),{confirmedClaims:0,usageNeedsReview:false,remainingUses:1});
 const used={...fresh,isUsed:true,usedBy:{_id:user},subscription:sub};
 assert.deepEqual(voucherUsage(used,[]),{confirmedClaims:0,usageNeedsReview:true,remainingUses:null});
 const evidence={_id:sub,user,voucherCode:"VOUCHER",amount:0,startDate:new Date(+createdAt+1000)};
 assert.equal(voucherUsage(used,[evidence]).confirmedClaims,1);
 assert.equal(voucherUsage(used,[{...evidence,amount:50}]).confirmedClaims,0);
 assert.equal(voucherUsage(used,[{...evidence,startDate:new Date(+createdAt-1000)}]).confirmedClaims,0);
 assert.equal(voucherUsage(used,[{...evidence,user:id}]).confirmedClaims,0);
});
test("promo aggregates require successful positive payments after code creation and matched subscription",async()=>{
 const rows=[{_id:id,code:"NEW",usedCount:4,createdAt,maxUses:20},{_id:sub,code:"PAID",usedCount:1,createdAt,maxUses:5}];
 const results=await loadPromoUsage(rows,{aggregate(p){
  assert.equal(p[0].$match.status,"success"); assert.deepEqual(p[0].$match.amount,{$gt:0});
  assert.equal(p[0].$match.$or[0].paidAt.$gte,createdAt);
  assert.ok(p.some(stage=>stage.$match?.["matched.0"]?.$exists));
  return {option:async()=>[{_id:{promoId:sub,code:"PAID"},count:1}]};
 }});
 assert.equal(results[0].confirmedClaims,0);assert.equal(results[0].usageNeedsReview,true);
 assert.equal(results[1].confirmedClaims,1);assert.equal(results[1].remainingUses,4);
});
test("admin create explicitly starts counters at zero irrespective of malicious usedCount or isUsed fields",async(t)=>{
 let pPayload,vPayload;
 t.mock.method(Promo,"create",async body=>{pPayload=body;return {...body,_id:id,createdAt};});
 t.mock.method(Plan,"findOne",()=>({select:()=>({lean:async()=>({duration:7})})}));
 t.mock.method(Voucher,"create",async body=>{vPayload=body;return {...body,_id:sub,createdAt,populate:async()=>{}};});
 const a=res();
 await makeAdminOffers(true).create({body:{code:"NEW20",discountType:"percentage",discountValue:20,maxUses:10,usedCount:4,settledOrders:["dummy"],reservedOrders:["dummy"]}},a);
 assert.equal(a.code,201);assert.equal(pPayload.usedCount,0);assert.deepEqual(pPayload.settledOrders,[]);assert.deepEqual(pPayload.reservedOrders,[]);assert.equal(a.body.promo.confirmedClaims,0);
 const b=res();
 await makeAdminOffers(false).create({body:{code:"GIFTNEW",plan:id,isUsed:true,usedBy:user,subscription:sub}},b);
 assert.equal(b.code,201);assert.equal(vPayload.isUsed,false);assert.equal(vPayload.usedBy,null);assert.equal(b.body.voucher.confirmedClaims,0);
});
