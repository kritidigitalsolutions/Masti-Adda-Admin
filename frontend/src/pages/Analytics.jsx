import { createElement, useEffect, useState } from "react";
import { BarChart3, ExternalLink, RefreshCw, IndianRupee, CreditCard, Tag, Ticket, Activity } from "lucide-react";
import API from "../api/axios";
import "./Analytics.css";

const fmt = new Intl.NumberFormat("en-IN");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const eventNames = { purchase: "Paid purchase", promo_quote_success: "Promo quote", voucher_redeemed: "Voucher redeemed" };
const isEventName = name => typeof name === "string" && (Object.hasOwn(eventNames, name) || /^api_[a-z_]{1,35}$/.test(name));
const labelEvent = name => eventNames[name] || ("API: " + name.slice(4).replace(/_/g, " "));
const statusNames = { queued: "Queued", dispatching: "Sending", accepted: "HTTP accepted", uncertain: "Needs review", expired: "Expired" };
const statusOrder = Object.keys(statusNames);
const reportUrl = "https://analytics.google.com/analytics/web/#/a411432705p558279193/reports";

function validate(data) {
  const b = data?.business, d = data?.delivery;
  return data?.success === true && b && d && typeof d.enabled === "boolean" &&
    typeof d.streams?.web === "boolean" && typeof d.streams?.android === "boolean" &&
    ["paidPayments", "recordedRevenue", "paidPromoOrders", "redeemedVouchers"].every(k => Number.isFinite(b[k]) && b[k] >= 0) &&
    Array.isArray(d.events) && d.events.every(e => isEventName(e.name) &&
      ["web", "android"].includes(e.stream) && statusOrder.includes(e.status) && Number.isSafeInteger(e.count) && e.count >= 0);
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const key = days + ":" + refresh;
  const current = result?.key === key ? result : null;
  useEffect(() => {
    const controller = new AbortController();
    API.get("/admin/analytics/summary", { params: { days }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!validate(data)) throw new Error("Invalid analytics response");
        setResult({ key, data });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, failed: true }); });
    return () => controller.abort();
  }, [days, key]);
  const data = current?.data;
  const rows = data?.delivery.events ?? [];
  const count = status => rows.reduce((total, row) => total + (row.status === status ? row.count : 0), 0);
  const stats = data ? [
    { icon: IndianRupee, name: "Recorded paid revenue", value: money.format(data.business.recordedRevenue), detail: "Successful INR payment records" },
    { icon: CreditCard, name: "Paid orders", value: fmt.format(data.business.paidPayments), detail: "Successful, positive-value payments" },
    { icon: Tag, name: "Paid promo orders", value: fmt.format(data.business.paidPromoOrders), detail: "Paid orders linked to a tracked promo" },
    { icon: Ticket, name: "Vouchers redeemed", value: fmt.format(data.business.redeemedVouchers), detail: "Redeemed gift codes, not paid revenue" },
  ] : [];
  return (
    <section className="ga-page">
      <header className="ga-header ga-card">
        <span className="ga-logo"><BarChart3 size={22}/></span>
        <div><h1>Analytics</h1><p>Business performance and Google Analytics delivery</p></div>
        <div className="ga-actions">
          <a href={reportUrl} target="_blank" rel="noopener noreferrer">Google Analytics <ExternalLink size={15}/></a>
          <button type="button" onClick={() => setRefresh(v => v + 1)}><RefreshCw size={15}/> Refresh</button>
        </div>
      </header>
      <nav className="ga-period" aria-label="Analytics reporting period">
        {[7,30,90].map(n => <button key={n} type="button" aria-pressed={days===n} onClick={()=>setDays(n)}>Last {n} days</button>)}
      </nav>
      {!current ? <div className="ga-card ga-state" role="status">Loading analyticsâ€¦</div>
        : current.failed ? <div className="ga-card ga-state" role="alert">Analytics cannot be loaded right now. <button type="button" onClick={()=>setRefresh(v=>v+1)}>Try again</button></div>
        : <>
          <div className="ga-grid">{stats.map(({ icon: Icon, name, value, detail }) => (
            <article className="ga-card ga-stat" key={name}>{createElement(Icon, { size:20 })}<p>{name}</p><strong>{value}</strong><small>{detail}</small></article>
          ))}</div>
          <div className="ga-card ga-delivery">
            <div className="ga-row"><Activity size={20}/><div><h2>GA4 server event delivery</h2><p>Verified conversions and successful user-initiated API actions only. Screen views and actual playback come from the frontend SDK.</p></div></div>
            <div className="ga-chips"><span className={data.delivery.enabled ? "ga-good":"ga-warn"}>{data.delivery.enabled ? "Server tracking enabled" : "Server tracking disabled"}</span>
              <span>Web: {data.delivery.streams.web ? "Configured" : "Not configured"}</span><span>Android: {data.delivery.streams.android ? "Configured" : "Not configured"}</span></div>
            {!data.delivery.enabled && <p role="status" className="ga-note">Server tracking will start after deployment secrets are configured and frontend consent context is provided. Existing web Analytics is separate.</p>}
            <div className="ga-grid ga-delivery-grid">{statusOrder.map(status => <div key={status}><span>{statusNames[status]}</span><strong>{fmt.format(count(status))}</strong></div>)}</div>
            <p className="ga-note">HTTP accepted confirms Google's receipt of a request, not appearance in GA reports. No automatic resend of ambiguous deliveries. Delivery history is retained for {data.delivery.retentionDays} days.</p>
            <div className="ga-table-wrap">
              {rows.length ? <table><thead><tr><th>Event</th><th>Stream</th>{statusOrder.map(s=><th key={s}>{statusNames[s]}</th>)}</tr></thead>
                <tbody>{[...new Set(rows.map(row => row.name))].sort().flatMap(name => ["web","android"].map(stream=>({name,stream}))).filter(group=>rows.some(r=>r.name===group.name&&r.stream===group.stream)).map(({name,stream})=><tr key={name+stream}><td>{labelEvent(name)}</td><td>{stream === "web" ? "Web" : "Android"}</td>{statusOrder.map(s=><td key={s}>{fmt.format(rows.find(r=>r.name===name&&r.stream===stream&&r.status===s)?.count??0)}</td>)}</tr>)}</tbody></table>
                : <p className="ga-state">No eligible server events recorded in this reporting period.</p>}
            </div>
          </div>
          <p className="ga-footer">Recorded business totals come from the payment and voucher database. User engagement, retention and device reports are available in Google Analytics.</p>
        </>}
    </section>
  );
}
