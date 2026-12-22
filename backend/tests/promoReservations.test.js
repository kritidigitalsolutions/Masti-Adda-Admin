const test = require("node:test");
const assert = require("node:assert/strict");
const { isTerminalUnpaid, createReservationService } = require("../services/promoReservations.service");
const { makeAdminOffers } = require("../controllers/admin/discountCodes.controller");
const Promo = require("../models/promocode.model");
const Voucher = require("../models/voucher.model");
const promo = "65a000000000000000000001";
const base = { _id: "p", clientTxnId: "TXN_123", merchantTxnId: "TXN_123", paymentId: "gateway", promoId: promo };
test("only explicit unpaid terminal statuses release promo reservations", () => {
  for (const status of ["EXPIRED","TIMEOUT","FAILED","CANCELLED","ABORTED"]) assert.equal(isTerminalUnpaid({status}), true);
  for (const status of ["PROCESSING","PENDING","INITIATED","SUCCESS","UNKNOWN"]) assert.equal(isTerminalUnpaid({status}),false);
  assert.equal(isTerminalUnpaid({status:"EXPIRED",paidAmount:5}),false);
  assert.equal(isTerminalUnpaid({status:"EXPIRED",status_code:"0000"}),false);
  assert.equal(isTerminalUnpaid({status:"EXPIRED",paid_amount:"5.00"}),false);
  assert.equal(isTerminalUnpaid({statusCode:"0300"}),false);
});
test("expired order releases without touching processing, paid, settled or mismatched orders",async()=>{
  let changed=0, released=0, activeSub=false, promoSettled=false;
  const svc=createReservationService({
    Promos:{exists:async()=>!promoSettled},Subscriptions:{exists:async()=>activeSub},
    Payments:{findOneAndUpdate:async(q)=>{assert.equal(q.paidAt,null);assert.equal(q.subscription,null);changed++;return base;}},
    release:async()=>{released++;return {modifiedCount:1};},
  });
  assert.equal(await svc.releaseVerifiedHold(base,{status:"PROCESSING"}),false);
  assert.equal(await svc.releaseVerifiedHold(base,{status:"EXPIRED",merchantTxnId:"another-order"}),false);
  activeSub=true;assert.equal(await svc.releaseVerifiedHold(base,{status:"EXPIRED"}),false);
  activeSub=false;promoSettled=true;assert.equal(await svc.releaseVerifiedHold(base,{status:"EXPIRED"}),false);
  promoSettled=false;assert.equal(await svc.releaseVerifiedHold(base,{status:"EXPIRED",merchantTxnId:base.merchantTxnId}),true);
  assert.equal(changed,1);assert.equal(released,1);
});
test("reconcile checks actual status and retains still-processing and unavailable orders",async()=>{
  const orders=["expired","processing","unavailable"].map(txn=>({...base,_id:txn,clientTxnId:txn,merchantTxnId:txn}));
  let released=[];
  const chain={select:()=>chain,sort:()=>chain,limit:()=>chain,lean:async()=>orders};
  const svc=createReservationService({
    Promos:{findById:()=>({select:()=>({lean:async()=>({reservedOrders:orders.map(o=>o.clientTxnId)})})}),exists:async()=>true},
    Subscriptions:{exists:async()=>false},
    Payments:{find:q=>{assert.ok(q.createdAt.$lte instanceof Date);return chain;},findOneAndUpdate:async()=>base,updateOne:async()=>{}},
    enquiry:async txn=>{if(txn==="unavailable") throw Error("offline");return {status:txn==="expired"?"EXPIRED":"PROCESSING"};},
    release:async(_,key)=>{released.push(key);return {modifiedCount:1};},
  });
  assert.deepEqual(await svc.reconcilePromo(promo),{checked:3,released:1,processing:1,unavailable:1,deferred:0});
  assert.deepEqual(released,["expired"]);
});
test("delete is soft archive for promo and voucher, retaining immutable history", async t=>{
  for(const [model,isPromo] of [[Promo,true],[Voucher,false]]){
    t.mock.method(model,"findOneAndUpdate",async(q,u)=>{assert.equal(q.deletedAt,null);assert.equal(u.$set.isActive,false);assert.ok(u.$set.deletedAt instanceof Date);assert.equal(u.$unset,undefined);return {_id:promo};});
    const res={code:200,status(n){this.code=n;return this;},json(b){this.body=b;return this;}};
    await makeAdminOffers(isPromo).deactivate({params:{id:promo}},res);
    assert.equal(res.body.success,true);assert.match(res.body.message,/history retained/);
  }
});
