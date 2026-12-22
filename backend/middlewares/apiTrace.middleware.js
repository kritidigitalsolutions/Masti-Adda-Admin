const {matchAction}=require("../services/analyticsActions");
const analytics=require("../services/analytics.service");
const {performance}=require("node:perf_hooks");
const mounts = [
  "/api/admin/delete-account-requests",
  "/api/user/delete-account-requests",
  "/api/user/delete-account-request",
  "/api/admin/microdramas-episodes",
  "/api/admin/audio-categories",
  "/api/notification-settings",
  "/api/admin/audio-episodes",
  "/api/admin/webpage-layout",
  "/api/microdramas-episodes",
  "/api/admin/audio-stories",
  "/api/admin/intro-screens",
  "/api/admin/notifications",
  "/api/admin/home-banners",
  "/api/admin/subscription",
  "/api/admin/companyInfo",
  "/api/admin/microdramas",
  "/api/continue-watching",
  "/api/admin/categories",
  "/api/audio-categories",
  "/api/admin/analytics",
  "/api/v1/app/comments",
  "/api/admin/activity",
  "/api/admin/ai-reels",
  "/api/admin/episodes",
  "/api/admin/payments",
  "/api/audio-episodes",
  "/api/audio-progress",
  "/api/watch-progress",
  "/api/webpage-layout",
  "/api/admin/content",
  "/api/admin/payment",
  "/api/admin/support",
  "/api/admin/voucher",
  "/api/audio-stories",
  "/api/intro-screens",
  "/api/notifications",
  "/api/admin/movies",
  "/api/admin/search",
  "/api/admin/series",
  "/api/home-banners",
  "/api/subscription",
  "/api/admin/legal",
  "/api/admin/plans",
  "/api/admin/promo",
  "/api/admin/users",
  "/api/companyInfo",
  "/api/interaction",
  "/api/microdramas",
  "/api/preferences",
  "/api/admin/auth",
  "/api/admin/help",
  "/api/admin/plan",
  "/api/admin/user",
  "/api/categories",
  "/api/watchlist",
  "/api/ai-reels",
  "/api/comments",
  "/api/episodes",
  "/api/content",
  "/api/payment",
  "/api/support",
  "/api/voucher",
  "/api/movies",
  "/api/rating",
  "/api/series",
  "/api/legal",
  "/api/plans",
  "/api/promo",
  "/api/auth",
  "/api/help",
  "/api/plan",
  "/api/user"
];
const allowedMethods=new Set(["GET","POST","PUT","PATCH","DELETE","OPTIONS","HEAD"]);
function routeLabel(req, base) {
  // Only Express's declared template plus fixed mount names, never the URL itself.
  const declared=req.route?.path;
  if (typeof declared==="string" && /^\/[a-zA-Z0-9_/:.-]*$/.test(declared)) {
    if (declared.startsWith("/api/")) return declared;
    if (base) return base+(declared==="/"?"":declared);
  }
  return (base||"/api")+"/<unmatched>";
}
function contextSummary(req, cfg) {
  const header=req.headers["x-analytics-context"];
  let input, source;
  if (header!=null) {
    source="header";
    if (typeof header!=="string" || header.length>1024) return {source,status:"invalid",platform:"UNKNOWN"};
    try { input=JSON.parse(header); } catch { return {source,status:"invalid",platform:"UNKNOWN"}; }
  } else if (req.body?.analytics!=null) { source="body";input=req.body.analytics; }
  else return {source:"none",status:"missing",platform:"UNKNOWN"};
  const platform=["web","android"].includes(input?.platform)?input.platform.toUpperCase():"UNKNOWN";
  if (input?.consent!==true) return {source,status:"no_consent",platform};
  const valid=analytics.parseContext(input,cfg);
  if (!valid) return {source,status:"invalid_or_disabled",platform};
  return {source,status:valid.requestId?"valid":"missing_uuid",platform};
}
function makeApiTrace({logger=line=>console.info(line),getSettings=analytics.settings,clock=()=>performance.now(),enabled=()=>process.env.API_TRACE_LOGS!=="false"}={}) {
  return (req,res,next)=>{
    if (!enabled() || !/^\/api(?:\/|$)/i.test(req.path)) return next();
    const start=clock(), pathAtStart=req.path;
    const lower=pathAtStart.toLowerCase();
    const base=mounts.find(m=>lower===m.toLowerCase()||lower.startsWith(m.toLowerCase()+"/"));
    let logged=false;
    const finish=aborted=>{
      if(logged)return;logged=true;
      try{
        const route=routeLabel(req,base);
        const method=allowedMethods.has(req.method)?req.method:"OTHER";
        const status=aborted?"ABORTED":res.statusCode;
        const elapsed=Math.max(0,Math.round(clock()-start));
        const {source,status:context,platform}=contextSummary(req,getSettings());
        const event=matchAction(req.method,pathAtStart);
        let result="not tracked (read/poll/auth/admin or unmapped)";
        if (event) result=req.ga4ApiResult || (aborted||res.statusCode<200||res.statusCode>=300?"skipped (unsuccessful request)":"awaiting eligible response");
        if (!event && req.method==="POST" && (lower==="/api/promo/apply"||lower==="/api/voucher/redeem")) result="conversion handler (see GA4 queue/delivery log)";
        if (!event && /^\/api\/payment(?:\/|$)/i.test(pathAtStart)) result="verified payment handler (see GA4 queue/delivery log)";
        const category=lower.startsWith("/api/admin/")?"ADMIN":platform!=="UNKNOWN"?platform:req.headers.origin?"BROWSER (unverified)":"CLIENT (unverified)";
        logger("[API] "+new Date().toISOString()+" | "+category+" | "+method+" "+route+" | HTTP "+status+" | "+elapsed+"ms | GA4 context="+context+" ("+source+") | "+(event?event+" | ":"")+result);
      }catch{/* Observability must not break request processing. */}
    };
    res.once("finish",()=>finish(false));
    res.once("close",()=>{if(!res.writableFinished)finish(true);});
    next();
  };
}
module.exports={makeApiTrace,contextSummary,routeLabel};
