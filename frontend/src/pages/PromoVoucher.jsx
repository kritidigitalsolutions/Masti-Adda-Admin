import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Trash2, Search, Tag, Ticket, X, Edit2, Power, CircleCheck, ListFilter, ChevronDown, ChevronLeft, ChevronRight, SearchX, CircleAlert } from "lucide-react";
import API from "../api/axios";
import "./Dashboard.css";
import "./PromoVoucher.css";

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const isoDate = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" });
const formatExpiry = (value) => value && Number.isFinite(new Date(value).getTime()) ? dateTime.format(new Date(value)) : "No expiry";
const options = ["All", "Active", "Inactive", "Expired", "Limit reached", "Redeemed", "Needs review"];
const getId = (item) => item?._id || item || "";
const blank = { code: "", discountType: "percentage", discountValue: "", maxUses: "100",
  applicablePlans: [], plan: "", expiryDate: "", description: "", isActive: true };
const detail = (value) => value == null ? "" : String(value);
const messageFor = (err, fallback) => err.response?.data?.message || fallback;
const statusClass = { Active: "good", Redeemed: "good", "Limit reached": "warn", Expired: "warn", Inactive: "quiet", "Needs review": "warn" };
const formatMoney = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

const formatCount = (value) => value.toLocaleString("en-IN");
const count = (value, fallback = 0) => Number.isSafeInteger(value) && value >= 0 ? value : fallback;
function claimCounts(item, promo) {
  const active = item.status === "Active";
  const claimed = count(item.confirmedClaims);
  const pending = promo ? count(item.reservedCount) : 0;
  const limit = promo ? count(item.maxUses) : 1;
  const unavailable = item.usageNeedsReview === true || item.remainingUses == null;
  const planAvailable = promo || (item.plan != null && item.plan?.isActive !== false);
  return { claimed, pending, limit, left: unavailable ? null : active && planAvailable ? count(item.remainingUses) : 0, checkoutAvailable: unavailable ? null : count(item.checkoutAvailable), review: unavailable };
}

function OfferDialog({ label, alert = false, onDismiss, busy, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    const trigger = document.activeElement;
    el.showModal();
    el.querySelector("[data-offer-initial-focus]:not(:disabled)")?.focus({ preventScroll: true });
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(":disabled")) trigger.focus({ preventScroll: true });
      else document.querySelector(".offer-new")?.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className={"offer-dialog" + (alert ? " offer-dialog-compact" : "")}
    role={alert ? "alertdialog" : undefined} aria-labelledby={label}
    onCancel={e => { e.preventDefault(); if (!busy) onDismiss(); }}>
    {children}
  </dialog>;
}

export default function PromoVoucher({ kind = "promo" }) {
  const isPromo = kind === "promo";
  const title = isPromo ? "Promo Codes" : "Vouchers";
  const singular = isPromo ? "Promo code" : "Voucher";
  const Icon = isPromo ? Tag : Ticket;
  const [items, setItems] = useState(null);
  const [plans, setPlans] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [planError, setPlanError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);

  const PAGE_SIZE = 12;

  useEffect(() => {
    const ctl = new AbortController();
    Promise.allSettled([
      API.get("/admin/" + kind, { signal: ctl.signal }),
      API.get("/admin/plan", { signal: ctl.signal }),
    ]).then(([codes, plansResult]) => {
      if (ctl.signal.aborted) return;
      const raw = codes.status === "fulfilled" && codes.value.data.success ? codes.value.data[kind + "s"] : null;
      const list = Array.isArray(raw) && raw.every(row => Number.isSafeInteger(row.confirmedClaims) && row.confirmedClaims >= 0 && typeof row.usageNeedsReview === "boolean") ? raw : null;
      const planList = plansResult.status === "fulfilled" && plansResult.value.data.success ? plansResult.value.data.plans : null;
      setItems(Array.isArray(list) ? list : null);
      setPlans(Array.isArray(planList) ? planList.filter(p => p.isActive !== false) : null);
      setLoadError(Array.isArray(list) ? "" : "Codes could not be loaded. Try refreshing.");
      setPlanError(Array.isArray(planList) ? "" : "Plans could not be loaded. Refresh before creating or editing codes.");
      setLoading(false);
    });
    return () => ctl.abort();
  }, [kind, refresh]);



  const selectedPlan = plans?.find(plan => plan._id === form?.plan);
  const closeForm = () => { setForm(null); setFormError(""); };
  const closeConfirm = () => { setConfirm(null); setFormError(""); };
  const reload = () => { setLoading(true); setRefresh(n => n + 1); };
  const matches = useMemo(() => (items || []).filter(item => {
    const q = search.trim().toLowerCase();
    return (filter === "All" || item.status === filter) &&
      (!q || item.code?.toLowerCase().includes(q) || item.description?.toLowerCase().includes(q));
  }), [items, filter, search]);
  const totals = useMemo(() => (items || []).reduce((total, item) => {
    const { claimed, left, review } = claimCounts(item, isPromo);
    return { claimed: total.claimed + claimed, left: total.left + (left ?? 0), review: total.review || review };
  }, { claimed: 0, left: 0, review: false }), [items, isPromo]);
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const rows = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const start = (item = null) => {
    setFormError(""); setNotice("");
    if (!item) { setForm({ ...blank }); return; }
    setForm({
      ...blank, _id: item._id, code: detail(item.code), discountType: item.discountType || "percentage",
      discountValue: detail(item.discountValue), maxUses: detail(item.maxUses),
      applicablePlans: (item.applicablePlans || []).map(getId), plan: getId(item.plan),
      expiryDate: item.expiryDate && Number.isFinite(new Date(item.expiryDate).getTime()) ? isoDate.format(new Date(item.expiryDate)) : "",
      description: detail(item.description), isActive: item.isActive !== false,
      codeLocked: isPromo && Boolean(item.usedCount || item.reservedCount || item.usageNeedsReview),
    });
  };
  const putField = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
  const save = async (e) => {
    e.preventDefault();
    if (saving || !form || plans === null) return;
    const payload = { code: form.code.trim().toUpperCase(), expiryDate: form.expiryDate || null,
      description: form.description, isActive: form.isActive };
    if (isPromo) Object.assign(payload, {
      discountType: form.discountType, discountValue: Number(form.discountValue), maxUses: Number(form.maxUses), applicablePlans: form.applicablePlans,
    });
    else payload.plan = form.plan;
    setSaving(true); setFormError(""); setNotice("");
    try {
      const response = form._id ? await API.put("/admin/" + kind + "/" + form._id, payload) : await API.post("/admin/" + kind, payload);
      if (response.data.success !== true) throw new Error("Save failed");
      setForm(null); setNotice(singular + " saved."); reload();
    } catch (e) { setFormError(messageFor(e, "Code could not be saved.")); }
    finally { setSaving(false); }
  };

  const changeStatus = async () => {
    if (!confirm || saving) return;
    setSaving(true); setFormError(""); setNotice("");
    try {
      const deleting = confirm.action === "delete";
      const next = !confirm.isActive;
      const response = deleting ? await API.delete("/admin/" + kind + "/" + confirm._id) :
        await API.put("/admin/" + kind + "/" + confirm._id, { isActive: next });
      if (response.data.success !== true) throw new Error("Update failed");
      setConfirm(null); setNotice(singular + (deleting ? " deleted. Usage history retained." : next ? " enabled." : " disabled. Usage history retained.")); reload();
    } catch (e) { setFormError(messageFor(e, "Status could not be updated.")); }
    finally { setSaving(false); }
  };

  function planLabels(item) {
    if (isPromo && !item.applicablePlans?.length) return "All eligible plans";
    const selected = isPromo ? item.applicablePlans : [item.plan];
    return selected.map(plan => plan?.name || plans?.find(p => p._id === getId(plan))?.name || "Plan unavailable").join(", ");
  }

  return <div className="page-section offer-page">
    <header className="offer-header">
      <div className="offer-heading">
        <span className="offer-mark"><Icon size={22} /></span>
        <div><h1>{title}</h1><p>{isPromo ? "Manage discounts for paid subscriptions." : "Manage single-use codes for complimentary access."}</p></div>
      </div>
      <div className="offer-actions">
        <button className="offer-btn" type="button" aria-label="Refresh codes" onClick={reload} disabled={loading}><RefreshCw size={16} /> Refresh</button>
        <button className="offer-btn offer-primary offer-new" type="button" onClick={() => start()} disabled={plans === null || loading || saving}><Plus size={17} /> New {singular.toLowerCase()}</button>
      </div>
    </header>
    {(loadError || planError) && <p className="offer-error" role="alert">{[loadError, planError].filter(Boolean).join(" ")}</p>}
    {!!notice && <p className="offer-success" role="status"><CircleCheck size={16} />{notice}</p>}

    {!loading && items !== null && <div className="offer-metrics">
      {[
        {label: isPromo ? "Total promo codes" : "Total vouchers", count: items.length, icon: Icon},
        {label: isPromo ? "Used (all codes)" : "Redeemed (all vouchers)", count: totals.claimed, icon: CircleCheck},
        {label: isPromo ? "Unused uses (all codes)" : "Available vouchers", count: totals.review ? null : totals.left, icon: Icon},
      ].map(({ label, count, icon: MetricIcon }) => <div className="offer-metric" key={label}>
        <span className="offer-metric-icon"><MetricIcon size={17} /></span><div><span>{label}</span><strong>{count === null ? "Review" : formatCount(count)}</strong></div>
      </div>)}
    </div>}

    {form && <OfferDialog label="offer-editor-title" busy={saving} onDismiss={closeForm}>
      <form className="offer-editor" onSubmit={save}>
        <header className="offer-dialog-head">
          <div className="offer-heading"><span className="offer-mark"><Icon size={21} /></span>
            <div><h2 id="offer-editor-title">{form._id ? "Edit " : "New "}{singular.toLowerCase()}</h2>
            <p>{isPromo ? "Set the discount and choose which plans can use it." : "Access lasts as long as the selected plan."}</p></div>
          </div>
          <button type="button" className="offer-btn offer-icon-btn" disabled={saving} onClick={closeForm} aria-label="Close editor"><X size={18} /></button>
        </header>
        <div className="offer-dialog-body">
      <div className="offer-fields">
        <label>Code <input data-offer-initial-focus required placeholder={isPromo ? "e.g. WEEKEND20" : "e.g. GIFT2026"} minLength={3} maxLength={40} pattern={"[A-Za-z0-9][A-Za-z0-9_\\-]{2,39}"} autoComplete="off"
          value={form.code} disabled={form.codeLocked} onChange={e => putField("code", e.target.value.toUpperCase())} /></label>
        {isPromo ? <>
          <label>Discount type <select value={form.discountType} onChange={e => putField("discountType", e.target.value)}><option value="percentage">Percentage</option><option value="flat">Fixed amount (INR)</option></select></label>
          <label>{form.discountType === "percentage" ? "Discount (%)" : "Discount (INR)"} <input type="number" required min="0.01" max={form.discountType === "percentage" ? "99.99" : "1000000"} step="0.01" value={form.discountValue} onChange={e => putField("discountValue", e.target.value)} /></label>
          <label>Usage limit <input type="number" required min={1} max={100000} step={1} value={form.maxUses} onChange={e => putField("maxUses", e.target.value)} /></label>
        </> : <>
          <label>Plan <select required value={form.plan} onChange={e => putField("plan", e.target.value)}>
            <option value="">Select a plan</option>
            {(plans || []).map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
            {form.plan && !plans?.some(p => p._id === form.plan) && <option value={form.plan}>Current plan unavailable</option>}
          </select></label>
          <div className="offer-duration">
            <span>Access duration</span>
            <output>{Number.isSafeInteger(selectedPlan?.duration) && selectedPlan.duration > 0 ? selectedPlan.duration + (selectedPlan.duration === 1 ? " day" : " days") : form.plan ? "Duration unavailable" : "Choose a plan"}</output>
            <small>Starts when the voucher is redeemed.</small>
          </div>
        </>}
        <label>{isPromo ? "Use by" : "Redeem by"} <input type="date" value={form.expiryDate} onChange={e => putField("expiryDate", e.target.value)} /><small>{isPromo ? "Optional. Last day to use the code (IST)." : "Optional. Last day to redeem (IST)."}</small></label>

        {isPromo && <details className="offer-plans">
          <summary>
            <span><strong>Eligible plans</strong><small>{form.applicablePlans.length ? form.applicablePlans.length + (form.applicablePlans.length === 1 ? " plan selected" : " plans selected") : "All active paid plans"}</small></span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="offer-plan-options">
          <small>Choose specific plans, or leave all unchecked to allow any active paid plan.</small>
          <div>{(plans || []).map(p => <label className="offer-check" key={p._id}>
            <input type="checkbox" checked={form.applicablePlans.includes(p._id)}
              onChange={e => putField("applicablePlans", e.target.checked ? [...form.applicablePlans, p._id] : form.applicablePlans.filter(id => id !== p._id))} /> {p.name}
          </label>)}</div>
          {form.applicablePlans.filter(id => !plans?.some(p => p._id === id)).map(id => <label className="offer-check" key={id}>
            <input type="checkbox" checked onChange={() => putField("applicablePlans", form.applicablePlans.filter(value => value !== id))} /> Unavailable plan (uncheck to remove)
          </label>)}
          </div>
        </details>}
                <label className="offer-description">Description (optional)<textarea rows={2} placeholder="Add a note for your team" maxLength={400} value={form.description} onChange={e => putField("description", e.target.value)} /></label>
        <label className="offer-active-row"><span><strong>Active</strong><small>{isPromo ? "Allow eligible users to apply the discount." : "Allow an eligible user to redeem this voucher."}</small></span>
          <input type="checkbox" role="switch" aria-label="Active" checked={form.isActive} onChange={e => putField("isActive", e.target.checked)} /></label>
      </div>
          {!!formError && <p className="offer-error" role="alert">{formError}</p>}
        </div>
        <footer className="offer-actions offer-footer">
          <button type="button" className="offer-btn" disabled={saving} onClick={closeForm}>Cancel</button>
          <button type="submit" className="offer-btn offer-primary" disabled={saving || plans === null}>{saving ? "Saving..." : form._id ? "Save changes" : isPromo ? "Create promo code" : "Create voucher"}</button>
        </footer>
      </form>
    </OfferDialog>}

    <section className="offers-list" aria-labelledby="offer-list-title">
      <div className="offer-list-tools">
        <div className="offer-list-title"><h2 id="offer-list-title">{isPromo ? "All promo codes" : "All vouchers"}</h2>
          {!loading && items !== null && <span>{matches.length.toLocaleString("en-IN")}{filter !== "All" || search.trim() ? " matching" : " total"}</span>}
        </div>
        <div className="offer-list-controls">
          <label className="offer-search"><Search size={16} /><input type="search" placeholder={isPromo ? "Search promo codes" : "Search vouchers"} aria-label="Search codes" value={search} onChange={e => {setSearch(e.target.value);setPage(1);}} /></label>
          <label className="offer-filter"><ListFilter size={16} /><select aria-label="Filter by status" value={filter} onChange={e => {setFilter(e.target.value);setPage(1);}}>
            {options.filter(value => isPromo ? value !== "Redeemed" : value !== "Limit reached").map(value => <option key={value} value={value}>{value === "All" ? "All statuses" : value}</option>)}
          </select></label>
        </div>
      </div>
      {loading || items === null || !matches.length ? <div className="offer-empty">
        <span className="offer-mark">{loading ? <RefreshCw size={23} /> : items === null ? <CircleAlert size={23} /> : search.trim() || filter !== "All" ? <SearchX size={23} /> : <Icon size={23} />}</span>
        <h3 role="status">{loading ? "Loading codes..." : items === null ? "Could not load codes" : search.trim() || filter !== "All" ? "No matching codes" : isPromo ? "No promo codes yet" : "No vouchers yet"}</h3>
        {!loading && (items === null ? <button className="offer-btn" type="button" onClick={reload}><RefreshCw size={15} /> Try again</button>
          : search.trim() || filter !== "All" ? <><p>Try another search or reset your filters.</p><button className="offer-btn" type="button" onClick={() => { setSearch(""); setFilter("All"); setPage(1); }}>Clear filters</button></>
          : <p>{isPromo ? "Create a promo code to offer a discount at checkout." : "Create a voucher to give someone complimentary access."}</p>)}
      </div> : <div className="offers-table-wrap"><table className="offers-table offer-table-polished">
        <colgroup><col className="offer-col-code"/><col className="offer-col-plan"/><col className="offer-col-benefit"/><col className="offer-col-usage"/><col className="offer-col-expiry"/><col className="offer-col-status"/><col className="offer-col-actions"/></colgroup>
        <thead><tr><th scope="col">Code</th><th scope="col">Plan</th><th scope="col">{isPromo ? "Discount" : "Validity"}</th><th scope="col">Usage</th><th scope="col">Expiry (IST)</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>{rows.map(item => {
          const { claimed, pending, limit, checkoutAvailable, review } = claimCounts(item, isPromo);
          return <tr key={item._id}>
          <td data-label="Code"><strong className="offer-code">{item.code}</strong>{item.description && <small>{item.description}</small>}</td>
          <td data-label="Plan">{planLabels(item)}</td>
          <td data-label={isPromo ? "Discount" : "Validity"} className="offer-benefit-cell">
            <span className="offer-benefit">{isPromo ? (item.discountType === "percentage" ? item.discountValue + "%" : formatMoney(item.discountValue)) : item.validityDays > 0 ? item.validityDays + (item.validityDays === 1 ? " day" : " days") : "Not available"}</span>
          </td>
          <td data-label="Usage" className="offer-usage-cell">
            <div className="offer-usage">
              <div className="offer-usage-heading"><strong>{formatCount(claimed)} <span>/ {formatCount(limit)}</span></strong><span className="offer-usage-caption">used</span></div>
              <div className="offer-progress" role="progressbar" aria-label={item.code + " confirmed usage"} aria-valuemin={0} aria-valuemax={Math.max(1, limit)} aria-valuenow={Math.min(claimed, Math.max(1, limit))} aria-valuetext={claimed + " of " + limit + " confirmed uses"}>
                <span className={claimed >= limit && limit > 0 ? "offer-progress-complete" : ""} style={{width: (limit ? Math.min(100, claimed / limit * 100) : 0) + "%"}} />
              </div>
              <div className="offer-usage-detail">
                {review ? <span className="offer-usage-review">Quota needs review</span> : <span>{formatCount(Math.max(0, limit - claimed))} unused</span>}
                {isPromo && pending > 0 && <span className="offer-pending" title={checkoutAvailable == null ? "Pending payments are not claims" : "Pending payments are not claims; " + checkoutAvailable + " currently available for checkout"}>{formatCount(pending)} pending</span>}
                {!isPromo && !review && claimed > 0 && item.usedBy?.name && <span className="offer-redeemer" title={item.usedBy.name}>Redeemed by {item.usedBy.name}</span>}
              </div>
            </div>
          </td>
          <td data-label="Expiry (IST)">{formatExpiry(item.expiryDate)}</td>
          <td data-label="Status"><span className={"offer-badge " + (statusClass[item.status] || "quiet")}>{item.status || "Unknown"}</span></td>
          <td data-label="Actions"><div className="offer-actions">
            {(!item.isUsed || isPromo) && <>
              <button className="offer-btn offer-icon-btn" type="button" title="Edit code" aria-label={"Edit " + item.code} disabled={saving || plans === null} onClick={() => start(item)}><Edit2 size={14} /></button>
              <button className="offer-btn offer-icon-btn" type="button" title={item.isActive ? "Disable code" : "Enable code"} aria-label={(item.isActive ? "Disable " : "Enable ") + item.code} disabled={saving} onClick={() => {setFormError("");setConfirm(item);}}><Power size={14} /></button>
            </>}
            <button type="button" className="offer-btn offer-icon-btn offer-delete" title="Delete code" aria-label={"Delete " + item.code} disabled={saving} onClick={()=>{setFormError("");setConfirm({...item, action:"delete"});}}><Trash2 size={14} /></button>
          </div></td>
        </tr>;})}</tbody>
      </table></div>}
      {!loading && items !== null && matches.length > 0 && <div className="offer-pagination">
        <span>Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, matches.length)} of {matches.length}</span>
        {pages > 1 && <div className="offer-actions">
          <button className="offer-btn offer-icon-btn" type="button" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
          <span>Page {currentPage} of {pages}</span>
          <button className="offer-btn offer-icon-btn" type="button" aria-label="Next page" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
        </div>}
      </div>}
    </section>
    {confirm && <OfferDialog label="offer-confirm-title" alert busy={saving} onDismiss={closeConfirm}>
      <div className="offer-confirm">
        <header className="offer-heading"><span className="offer-mark">{confirm.action === "delete" ? <Trash2 size={20} /> : <Power size={20} />}</span><h2 id="offer-confirm-title">{confirm.action === "delete" ? "Delete" : confirm.isActive ? "Disable" : "Enable"} {confirm.code}?</h2></header>
        <p>{confirm.action === "delete" ? "Remove this code from the list and stop new use. Existing checkout and redemption history stays safe. The code cannot be reused." : confirm.isActive ? "New uses will stop. Existing usage and redemptions are kept." : "Eligible users can use this code again if it has not expired."}</p>
        {!!formError && <p className="offer-error" role="alert">{formError}</p>}
      </div>
      <footer className="offer-actions offer-footer">
        <button type="button" className="offer-btn" data-offer-initial-focus disabled={saving} onClick={closeConfirm}>Cancel</button>
        <button type="button" className="offer-btn offer-primary" disabled={saving} onClick={changeStatus}>{saving ? "Saving..." : confirm.action === "delete" ? "Delete" : confirm.isActive ? "Disable" : "Enable"}</button>
      </footer>
    </OfferDialog>}
  </div>;
}
