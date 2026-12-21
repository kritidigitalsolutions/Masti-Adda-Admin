import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { 
  CreditCard, RefreshCw, Search, Loader, Eye, Trash2, Ban, X, 
  Calendar, TrendingUp, Users, Clock, FileSpreadsheet, FileText, 
  Copy, CheckCheck, Shield, AlertCircle, CheckCircle, 
  ChevronLeft, ChevronRight, Sparkles, ArrowUpRight
} from "lucide-react";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import API, { API_BASE_URL } from "../api/axios";
import { getInitialsAvatar } from "../utils/avatar";
import { useToast } from "../App";
import "./Dashboard.css";
import "./Subscription.css";

const money = (amount, currency = "INR") => {
  if (!Number.isFinite(amount) || !currency) return "\u2014";
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount); }
  catch { return "\u2014"; }
};
const amountPaid = (record) => money(record.paidAmount, record.currency);
const labels = { active: "Active", expired: "Expired", cancelled: "Cancelled", pending: "Pending", failed: "Failed", paid_no_access: "Paid / no access record" };
const rowStatus = (record) => record.status === "active" && record.endDate && new Date(record.endDate) < new Date() ? "expired" : record.status;
const statusLabel = (record) => labels[rowStatus(record)] || "Unknown";
const paymentLabel = (record) => ({ success: "Paid", pending: "Pending", failed: "Failed" })[record.rawPaymentStatus] || "No verified payment";


const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const subDate = value => value && Number.isFinite(new Date(value).getTime()) ? dateFormat.format(new Date(value)) : "-";
const startOfPlan = record => ["pending", "failed", "paid_no_access"].includes(record.status) ? null :
  record.planStartDate === undefined ? record.startDate : record.planStartDate;

function PlanDates({ record }) {
  const start = startOfPlan(record);
  return <div className="sub-row-dates">
    <span><small>Start</small><strong>{subDate(start)}</strong></span>
    <span><small>Expiry</small><strong>{start ? subDate(record.endDate) : "-"}</strong></span>
  </div>;
}

function PaymentCell({ record }) {
  return <div className="sub-row-payment">
    {record.rawPaymentStatus === "success" ? <strong>{amountPaid(record)}</strong>
      : record.rawPaymentStatus == null ? <small>No payment recorded</small> : <span className="sub-muted">-</span>}
  </div>;
}

function PassHistory({ subscriberId, rows }) {
  if (!subscriberId) return <div className="sub-history-empty">Subscriber record unavailable.</div>;
  const history = rows.filter(row => row.user?._id != null && String(row.user._id) === String(subscriberId));
  const groups = [
    ["Paid purchases", history.filter(row => row.rawPaymentStatus === "success")],
    ["Voucher and other access", history.filter(row => !row.isPaymentRecord && row.rawPaymentStatus == null)],
    ["Pending and failed payments", history.filter(row => ["pending", "failed"].includes(row.rawPaymentStatus))],
  ];
  if (groups.every(([, entries]) => entries.length === 0)) return <div className="sub-history-empty">No pass history recorded.</div>;
  return <div className="sub-history">
    {groups.map(([label, entries]) => entries.length > 0 && <section key={label}>
      <h4>{label} <span>{entries.length}</span></h4>
      <ul>{entries.map(row => {
        const paid = row.rawPaymentStatus === "success";
        const attempted = ["pending", "failed"].includes(row.rawPaymentStatus);
        const start = startOfPlan(row);
        const date = paid ? row.paidAt || row.createdAt : attempted ? row.createdAt : start || row.createdAt;
        const source = row.voucherCode ? "Voucher: " + row.voucherCode : row.promoCode ? "Promo: " + row.promoCode : null;
        const state = rowStatus(row);
        return <li key={row._id}>
          <div className="sub-history-line">
            <strong>{row.plan?.name || (typeof row.plan === "string" ? row.plan : "Plan not recorded")}</strong>
            <span className={"badge badge-" + (paid ? "active" : state === "paid_no_access" ? "expired" : state)}>{paid ? "Paid" : statusLabel(row)}</span>
          </div>
          <div className="sub-history-line sub-history-meta">
            <span>{paid ? "Purchased" : attempted ? "Attempted" : "Recorded"}: {subDate(date)}</span>
            {paid && <strong>{amountPaid(row)}</strong>}
          </div>
          {start && <div className="sub-history-meta">Access: {subDate(start)}{row.endDate ? " to " + subDate(row.endDate) : ""}</div>}
          {state === "paid_no_access" && <div className="sub-history-meta">No access record linked to this purchase.</div>}
          {source && <div className="sub-history-source">{source}</div>}
        </li>;
      })}</ul>
    </section>)}
  </div>;
}

export default function SubscriptionPage() {
  const { showToast } = useToast() || {};

  // Core Data States
  const [subs, setSubs] = useState([]);
  const [incomeStats, setIncomeStats] = useState(null);
  const [accessStats, setAccessStats] = useState(null);
  const [listFailed, setListFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // "all" | "active" | "expired" | "cancelled"
  const [dateFilter, setDateFilter] = useState("all"); // "all" | "today" | "yesterday" | "this_month"

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Multi-selection
  const [selectedSubIds, setSelectedSubIds] = useState(new Set());
  const [copiedKey, setCopiedKey] = useState("");

  // Modals
  const [viewSub, setViewSub] = useState(null);
  const [detailTab, setDetailTab] = useState("overview");
  const openDetails = (sub) => { setDetailTab("overview"); setViewSub(sub); };

  // Custom Confirmation & Alert Dialog
  const [dialog, setDialog] = useState({
    isOpen: false,
    title: "",
    message: "",
    type: "danger",
    confirmText: "Confirm",
    cancelText: "Cancel",
    showCancel: true,
    onConfirm: null,
  });

  const showConfirm = ({ title, message, type = "danger", confirmText = "Confirm", cancelText = "Cancel", onConfirm }) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type,
      confirmText,
      cancelText,
      showCancel: true,
      onConfirm,
    });
  };

  const showAlert = (title, message, type = "info") => {
    setDialog({
      isOpen: true,
      title,
      message,
      type,
      confirmText: "OK",
      showCancel: false,
      onConfirm: () => setDialog(prev => ({ ...prev, isOpen: false })),
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedSubIds(new Set());
  }, [searchQuery, statusFilter, dateFilter]);

  const fetchData = async () => {
    setLoading(true);
    const [list, income, access] = await Promise.allSettled([
      API.get("/admin/subscription/all"),
      API.get("/admin/subscription/paid-income-stats"),
      API.get("/admin/subscription/dashboard-stats"),
    ]);
    const result = (value) => value.status === "fulfilled" && value.value.data.success === true ? value.value.data : null;
    const rows = result(list)?.subscriptions;
    setSubs(Array.isArray(rows) ? rows : []);
    setListFailed(!Array.isArray(rows));
    setIncomeStats(result(income)?.data ?? null);
    setAccessStats(result(access)?.data ?? null);
    if (!Array.isArray(rows)) showToast?.("Failed to load subscriptions", "error");
    setLoading(false);
  };

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 2000);
  };

  const getImageUrl = (path) => {
    if (!path) return null;
    if (path.startsWith("http")) return path;
    const serverUrl = API_BASE_URL.replace("/api", "").replace(/\/+$/, "");
    const cleanPath = path.replace(/\\/g, "/").replace(/^\/+/, "");
    return `${serverUrl}/${cleanPath}`;
  };

  const endedCountsAvailable = Number.isSafeInteger(accessStats?.expirySubscriptionCount) &&
    Number.isSafeInteger(accessStats?.cancelledSubscriptionCount);

  // Cancel subscription action
  const handleCancelSubscription = (sub) => {
    showConfirm({
      title: "Cancel Subscription",
      message: `Are you sure you want to cancel ${sub.user?.name || "this user"}'s subscription? The subscriber will immediately lose premium access.`,
      type: "danger",
      confirmText: "Yes, Cancel Subscription",
      onConfirm: async () => {
        try {
          const res = await API.patch(`/admin/subscription/${sub._id}/cancel`);
          if (res.data?.success) {
            if (showToast) showToast("Subscription cancelled successfully", "success");
            fetchData();
            if (viewSub && viewSub._id === sub._id) {
              setViewSub(prev => ({ ...prev, status: "cancelled" }));
            }
          }
        } catch (err) {
          console.error(err);
          showAlert("Error", err.response?.data?.message || "Failed to cancel subscription.");
        }
      }
    });
  };

  // Delete subscription record
  const handleDeleteSubscription = (sub) => {
    showConfirm({
      title: "Delete Subscription Record",
      message: "Are you sure you want to permanently delete this subscription record? This action cannot be undone.",
      type: "danger",
      confirmText: "Delete Record",
      onConfirm: async () => {
        try {
          const res = await API.delete(`/admin/subscription/${sub._id}`);
          if (res.data?.success) {
            if (showToast) showToast("Subscription record deleted", "success");
            fetchData();
            if (viewSub && viewSub._id === sub._id) setViewSub(null);
          }
        } catch (err) {
          console.error(err);
          showAlert("Error", err.response?.data?.message || "Failed to delete subscription.");
        }
      }
    });
  };


  // Filter & Search Logic
  const filteredSubs = useMemo(() => {
    const now = new Date();

    return subs.filter((sub) => {
      const isActive = (sub.status === "active" || sub.status === "success") && sub.endDate && new Date(sub.endDate) > now;
      const isCancelled = sub.status === "cancelled";
      const isPending = sub.status === "pending";
      const isFailed = sub.status === "failed";
      const isExpired = sub.status === "expired" || ((sub.status === "active" || sub.status === "success") && sub.endDate && new Date(sub.endDate) <= now);

      if (statusFilter === "active" && !isActive) return false;
      if (statusFilter === "pending" && !isPending) return false;
      if (statusFilter === "failed" && !isFailed) return false;
      if (statusFilter === "cancelled" && !isCancelled) return false;
      if (statusFilter === "expired" && !isExpired) return false;

      // Successful payments follow the same paid date and IST calendar as Dashboard revenue.
      if (dateFilter !== "all") {
        const stamp = sub.rawPaymentStatus === "success" ? sub.paidAt : sub.createdAt || sub.startDate;
        if (!stamp) return false;
        const day = 86400000, offset = 330 * 60000;
        const local = new Date(now.getTime() + offset);
        const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset;
        const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset;
        const timestamp = new Date(stamp).getTime();
        if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return false;
        if (dateFilter === "today" && timestamp < midnight) return false;
        if (dateFilter === "yesterday" && (timestamp < midnight - day || timestamp >= midnight)) return false;
        if (dateFilter === "this_month" && timestamp < monthStart) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const userName = (sub.user?.name || "").toLowerCase();
        const userEmail = (sub.user?.email || "").toLowerCase();
        const userPhone = (sub.user?.phone || "").toLowerCase();
        const planName = (sub.plan?.name || sub.plan || "").toLowerCase();
        const subId = (sub.subscriptionId || "").toLowerCase();
        const payId = (sub.paymentId || "").toLowerCase();
        const voucher = (sub.voucherCode || "").toLowerCase();
        const promo = (sub.promoCode || "").toLowerCase();

        return (
          userName.includes(q) ||
          userEmail.includes(q) ||
          userPhone.includes(q) ||
          planName.includes(q) ||
          subId.includes(q) ||
          payId.includes(q) ||
          voucher.includes(q) ||
          promo.includes(q)
        );
      }

      return true;
    });
  }, [subs, statusFilter, dateFilter, searchQuery]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredSubs.length / ITEMS_PER_PAGE) || 1;
  const paginatedSubs = useMemo(() => {
    return filteredSubs.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
  }, [filteredSubs, currentPage]);

  // Selection handlers
  const isAllSelected = paginatedSubs.length > 0 && paginatedSubs.every(s => selectedSubIds.has(s._id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedSubIds(new Set());
    } else {
      const next = new Set(selectedSubIds);
      paginatedSubs.forEach(s => next.add(s._id));
      setSelectedSubIds(next);
    }
  };

  const handleToggleSelect = (id) => {
    const next = new Set(selectedSubIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedSubIds(next);
  };

  // Export to Excel
  const handleExportExcel = () => {
    const dataset = selectedSubIds.size > 0 
      ? subs.filter(s => selectedSubIds.has(s._id))
      : paginatedSubs;

    if (dataset.length === 0) {
      showAlert("Export", "No subscription records available to export.");
      return;
    }

    const data = dataset.map((s, idx) => ({
      "#": idx + 1,
      "Subscriber Name": s.user?.name || "Unnamed",
      "Email": s.user?.email || "N/A",
      "Phone": s.user?.phone || "N/A",
      "Plan": s.plan?.name || "Plan unavailable",
      "Amount Paid": amountPaid(s),
      "Payment Status": paymentLabel(s),
      "Status": statusLabel(s),
      "Start Date": subDate(startOfPlan(s)),
      "End Date": s.endDate ? new Date(s.endDate).toLocaleDateString("en-IN") : "N/A",
      "Order ID": s.subscriptionId || "N/A",
      "Payment ID": s.paymentId || "N/A",
      "Promo / Voucher": s.voucherCode || s.promoCode || "None"
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Subscriptions");
    XLSX.writeFile(workbook, `Subscriptions_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Export to PDF
  const handleExportPDF = () => {
    const dataset = selectedSubIds.size > 0 
      ? subs.filter(s => selectedSubIds.has(s._id))
      : paginatedSubs;

    if (dataset.length === 0) {
      showAlert("Export", "No subscription records available to export.");
      return;
    }

    const doc = new jsPDF("landscape");
    doc.setFontSize(16);
    doc.text("Masti Adda OTT - Subscription Records", 14, 18);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Generated on ${new Date().toLocaleString("en-IN")} | Total Records: ${dataset.length}`, 14, 25);

    const tableRows = dataset.map((s, idx) => [
      idx + 1,
      s.user?.name || "Unnamed",
      s.user?.email || s.user?.phone || "—",
      s.plan?.name || "Plan unavailable",
      amountPaid(s) + " / " + paymentLabel(s),
      statusLabel(s),
      subDate(startOfPlan(s)),
      s.endDate ? new Date(s.endDate).toLocaleDateString("en-IN") : "—",
      s.paymentId || s.subscriptionId || "—"
    ]);

    autoTable(doc, {
      head: [["#", "Subscriber", "Contact", "Plan", "Amount", "Status", "Start Date", "Expiry", "Ref ID"]],
      body: tableRows,
      startY: 30,
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [26, 26, 30], textColor: [255, 209, 26] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    doc.save(`Subscriptions_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="page-section sub-page">
      {/* Page Hero Banner */}
      <div className="pg-header sub-hero-banner">
        <div className="sub-hero-left">
          <div className="pg-title-icon sub-hero-icon">
            <CreditCard size={24} />
          </div>
          <div>
            <h1 className="pg-title" style={{ margin: 0 }}>
              Subscription Management
            </h1>
            <p className="pg-sub" style={{ marginTop: 4 }}>
              Monitor platform revenue streams, subscriber validity, and active access plans
            </p>
          </div>
        </div>

        <div className="sub-hero-actions">
          <span className="sub-live-chip">
            <span className="sub-live-dot" />
            {loading ? "..." : Number.isSafeInteger(accessStats?.totalSubscribedUsers) ? accessStats.totalSubscribedUsers.toLocaleString("en-IN") + " Active Now" : "Access count unavailable"}
          </span>
          <button
            className="btn btn-ghost sub-refresh-btn"
            onClick={fetchData}
            disabled={loading}
            title="Refresh Subscriptions List"
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Symmetrical 4-Card Executive KPI Grid */}
      <div className="kpi-grid sub-kpi-grid">
        {/* Total Revenue */}
        <div className="kpi-card accent-gold">
          <div className="kpi-header">
            <span className="kpi-label">Total Revenue</span>
            <div className="kpi-icon-badge icon-amber">
              <TrendingUp size={15} />
            </div>
          </div>
          <div className="kpi-value">{loading ? "..." : Number.isFinite(incomeStats?.totalIncome) ? money(incomeStats.totalIncome) : "Unavailable"}</div>
          <div className="kpi-footer" style={{ color: "var(--text-muted)" }}>
            Successful INR payments
          </div>
        </div>

        {/* Today's Revenue */}
        <div className="kpi-card accent-emerald">
          <div className="kpi-header">
            <span className="kpi-label">Today's Revenue</span>
            <div className="kpi-icon-badge icon-emerald">
              <Calendar size={15} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: "#10B981" }}>
            {loading ? "..." : Number.isFinite(incomeStats?.todayIncome) ? money(incomeStats.todayIncome) : "Unavailable"}
          </div>
          <div className="kpi-footer" style={{ color: "#10B981" }}>
            Successful INR payments today (IST)
          </div>
        </div>

        {/* Active Subscribers */}
        <div className="kpi-card accent-blue">
          <div className="kpi-header">
            <span className="kpi-label">Active Subscribers</span>
            <div className="kpi-icon-badge icon-blue">
              <Users size={15} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: "#3B82F6" }}>
            {loading ? "..." : Number.isSafeInteger(accessStats?.totalSubscribedUsers) ? accessStats.totalSubscribedUsers.toLocaleString("en-IN") : "Unavailable"}
          </div>
          <div className="kpi-footer" style={{ color: "#3B82F6" }}>
            Unique users with active access
          </div>
        </div>

        {/* Expired / Cancelled */}
        <div className="kpi-card accent-rose">
          <div className="kpi-header">
            <span className="kpi-label">Expired / Cancelled</span>
            <div className="kpi-icon-badge icon-pink">
              <Clock size={15} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: "#F43F5E" }}>
            {loading ? "..." : !endedCountsAvailable ? "Unavailable" : (accessStats.expirySubscriptionCount + accessStats.cancelledSubscriptionCount).toLocaleString("en-IN")}
          </div>
          <div className="kpi-footer" style={{ color: "#F43F5E" }}>
            {!endedCountsAvailable ? "Access counts unavailable" : accessStats.cancelledSubscriptionCount + " cancelled / " + accessStats.expirySubscriptionCount + " expired"}
          </div>
        </div>
      </div>

      {/* Main Content Box & Toolbar */}
      <div className="content-box sub-content-card">
        <div className="sub-list-header">
          <div><h2>Subscriptions</h2><p>{loading ? "Loading records..." : listFailed ? "Records unavailable" : filteredSubs.length.toLocaleString("en-IN") + " records"}</p></div>
          <div className="sub-export-group">
            {selectedSubIds.size > 0 && <span className="sub-selected">{selectedSubIds.size} selected</span>}
            <button type="button" onClick={handleExportExcel} className="sub-export-pill excel" title="Export selected or current-page records to Excel"><FileSpreadsheet size={15} /> Excel</button>
            <button type="button" onClick={handleExportPDF} className="sub-export-pill pdf" title="Export selected or current-page records to PDF"><FileText size={15} /> PDF</button>
          </div>
        </div>
        <div className="sub-list-controls">
          <div className="sub-list-search">
            <label className="search-field sub-search-field">
              <Search size={15} aria-hidden="true" />
              <input type="search" placeholder="Search subscriptions" aria-label="Search subscriptions"
                value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
            </label>
            <label className="sub-list-date"><Calendar size={15} aria-hidden="true"/>
              <select aria-label="Filter by date" value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
                <option value="all">All dates</option><option value="today">Today</option>
                <option value="yesterday">Yesterday</option><option value="this_month">This month</option>
              </select>
            </label>
          </div>
          <div className="sub-filter-chips" role="group" aria-label="Filter by subscription status">
            {[["all","All"],["active","Active"],["pending","Pending"],["failed","Failed"],["expired","Expired"],["cancelled","Cancelled"]].map(([value,label]) =>
              <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>)}
          </div>
        </div>

        {/* Subscriptions Table */}
        {loading ? (
          <div className="empty-state" style={{ padding: "36px 0" }}>
            <Loader size={20} className="spin-icon" style={{ color: "var(--primary)", margin: "0 auto 8px auto" }} />
            <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Loading subscription records...</p>
          </div>
        ) : (
          <>
            <div className="sub-desktop-table">
              <table className="tbl subscription-table" aria-label="Subscription records">
                <colgroup>
                  <col className="sub-col-select" /><col className="sub-col-index" /><col />
                  <col className="sub-col-plan" /><col className="sub-col-dates" /><col className="sub-col-payment" />
                  <col className="sub-col-status" /><col className="sub-col-actions" />
                </colgroup>
                <thead><tr>
                  <th scope="col" className="sub-select-cell"><input type="checkbox" aria-label="Select all on this page" checked={isAllSelected} onChange={handleToggleSelectAll} /></th>
                  <th scope="col">#</th><th scope="col">Subscriber</th><th scope="col">Plan</th>
                  <th scope="col">Plan dates</th><th scope="col">Payment</th><th scope="col">Status</th><th scope="col" className="sub-actions-col">Actions</th>
                </tr></thead>
                <tbody>
                  {paginatedSubs.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: "center" }}>
                        <div className="empty-state" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "48px 20px" }}>
                          <CreditCard size={32} style={{ color: "var(--text-muted)", opacity: 0.5, marginBottom: 10 }} />
                          <p style={{ fontSize: "0.88rem", fontWeight: 600, color: "var(--text)", margin: 0 }}>{listFailed ? "Subscriptions unavailable" : "No subscription records found"}</p>
                          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 4, marginBottom: 0 }}>
                            {searchQuery ? "Try refining your search query or filter criteria" : "Active and historical subscriptions will appear here"}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedSubs.map((sub, i) => {
                      const itemIndex = (currentPage - 1) * ITEMS_PER_PAGE + i + 1;
                      const avatarSrc = sub.user?.profileImage || sub.user?.profilePic || sub.user?.avatar;
                      const fallbackAvatar = getInitialsAvatar(sub.user?.name || sub.user?.email || "Subscriber");
                      const now = new Date();
                      const endDate = sub.endDate ? new Date(sub.endDate) : null;
                      const isPending = sub.status === "pending";
                      const isFailed = sub.status === "failed";
                      const isActive = (sub.status === "active" || sub.status === "success") && endDate && endDate > now;
                      const isCancelled = sub.status === "cancelled";
                      const daysRemaining = endDate ? Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)) : 0;

                      return (
                        <tr key={sub._id}>
                          {/* Checkbox */}
                          <td style={{ textAlign: "center" }}>
                            <input
                              type="checkbox"
                              checked={selectedSubIds.has(sub._id)}
                              onChange={() => handleToggleSelect(sub._id)}
                              style={{ cursor: "pointer" }}
                            />
                          </td>

                          {/* Index */}
                          <td style={{ color: "var(--text-muted)", fontWeight: 600, fontSize: "0.78rem" }}>
                            {itemIndex}
                          </td>

                          {/* Subscriber Cell */}
                          <td>
                            <div className="user-cell">
                              <div className="u-avatar">
                                <img
                                  src={avatarSrc ? getImageUrl(avatarSrc) : fallbackAvatar}
                                  alt=""
                                  onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = fallbackAvatar;
                                  }}
                                />
                              </div>
                              <div className="sub-subscriber-meta">
                                <span className="u-name">{sub.user?.name || "Unnamed Subscriber"}</span>
                                <span className="sub-subscriber-contact">
                                  {sub.user?.email || sub.user?.phone || "No contact info"}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td><span className="sub-row-plan">{sub.plan?.name || (typeof sub.plan === "string" ? sub.plan : "Plan unavailable")}</span></td>
                          <td><PlanDates record={sub} /></td>
                          <td><PaymentCell record={sub} /></td>

                          {/* Status */}
                          <td>
                            <span className={`badge ${
                              isPending
                                ? "badge-pending"
                                : isFailed
                                ? "badge-failed"
                                : isActive
                                ? "badge-active"
                                : isCancelled
                                ? "badge-cancelled"
                                : "badge-expired"
                            }`}>
                              {isPending
                                ? "Pending"
                                : isFailed
                                ? "Failed"
                                : isActive
                                ? "Active"
                                : isCancelled
                                ? "Cancelled"
                                : statusLabel(sub)}
                            </span>
                            {isActive && <small className="sub-status-note">{daysRemaining} {daysRemaining === 1 ? "day" : "days"} left</small>}
                            {(isPending || isFailed) && sub.createdAt && <small className="sub-status-note">Attempt: {subDate(sub.createdAt)}</small>}
                          </td>

                          {/* Action Buttons */}
                          <td className="sub-actions-col">
                            <div className="sub-actions-wrap">
                              {/* View Details */}
                              <button
                                className="icon-btn view"
                                onClick={() => openDetails(sub)}
                                title="View Subscription Details"
                                aria-label="View Subscription Details"
                              >
                                <Eye size={15} />
                              </button>

                              {/* Cancel Subscription if active, else delete */}
                              {isActive ? (
                                <button
                                  className="icon-btn del"
                                  onClick={() => handleCancelSubscription(sub)}
                                  title="Cancel Subscription"
                                  aria-label="Cancel Subscription"
                                >
                                  <Ban size={15} />
                                </button>
                              ) : (
                                <button
                                  className="icon-btn del"
                                  onClick={() => handleDeleteSubscription(sub)}
                                  title="Delete Subscription Record"
                                  aria-label="Delete Subscription Record"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List View */}
            <div className="sub-mobile-list">
              {paginatedSubs.length === 0 ? (
                <div className="empty-state" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "36px 14px" }}>
                  <CreditCard size={32} style={{ color: "var(--text-muted)", opacity: 0.5, marginBottom: 10 }} />
                  <p style={{ fontSize: "0.88rem", fontWeight: 600, color: "var(--text)", margin: 0 }}>{listFailed ? "Subscriptions unavailable" : "No subscription records found"}</p>
                  <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 4, marginBottom: 0 }}>
                    {searchQuery ? "Try refining your search query or filter criteria" : "Active and historical subscriptions will appear here"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="sub-mobile-select-bar">
                    <label className="sub-mobile-select-label">
                      <input
                        type="checkbox"
                        className="sub-mobile-checkbox"
                        checked={isAllSelected}
                        onChange={handleToggleSelectAll}
                      />
                      <span>Select All ({paginatedSubs.length})</span>
                    </label>
                    {selectedSubIds.size > 0 && (
                      <span>
                        <strong style={{ color: "var(--primary)" }}>{selectedSubIds.size}</strong> selected
                      </span>
                    )}
                  </div>

                  {paginatedSubs.map((sub, i) => {
                    const itemIndex = (currentPage - 1) * ITEMS_PER_PAGE + i + 1;
                    const avatarSrc = sub.user?.profileImage || sub.user?.profilePic || sub.user?.avatar;
                    const fallbackAvatar = getInitialsAvatar(sub.user?.name || sub.user?.email || "Subscriber");
                    const now = new Date();
                    const endDate = sub.endDate ? new Date(sub.endDate) : null;
                    const isPending = sub.status === "pending";
                    const isFailed = sub.status === "failed";
                    const isActive = (sub.status === "active" || sub.status === "success") && endDate && endDate > now;
                    const isCancelled = sub.status === "cancelled";
                    const daysRemaining = endDate ? Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)) : 0;

                    return (
                      <div key={sub._id} className="sub-mobile-card">
                        <div className="sub-mobile-card-top">
                          <div className="sub-mobile-user-wrap">
                            <input
                              type="checkbox"
                              className="sub-mobile-checkbox"
                              checked={selectedSubIds.has(sub._id)}
                              onChange={() => handleToggleSelect(sub._id)}
                            />
                            <div className="u-avatar">
                              <img
                                src={avatarSrc ? getImageUrl(avatarSrc) : fallbackAvatar}
                                alt={sub.user?.name || "Subscriber"}
                                onError={(e) => {
                                  e.target.onerror = null;
                                  e.target.src = fallbackAvatar;
                                }}
                              />
                            </div>
                            <div className="sub-mobile-user-meta">
                              <h4 className="sub-mobile-name">{sub.user?.name || "Unnamed Subscriber"}</h4>
                              <div className="sub-mobile-contact">
                                {sub.user?.email || sub.user?.phone || "No contact info"}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`badge ${
                              isPending
                                ? "badge-pending"
                                : isFailed
                                ? "badge-failed"
                                : isActive
                                ? "badge-active"
                                : isCancelled
                                ? "badge-cancelled"
                                : "badge-expired"
                            }`}
                            style={{ flexShrink: 0 }}
                          >
                            {isPending
                              ? "Pending"
                              : isFailed
                              ? "Failed"
                              : isActive
                              ? "Active"
                              : isCancelled
                              ? "Cancelled"
                              : statusLabel(sub)}
                          </span>
                        </div>

                        <div className="sub-mobile-meta-row">
                          <span className="sub-row-plan">{sub.plan?.name || (typeof sub.plan === "string" ? sub.plan : "Plan unavailable")}</span>
                          {isActive && <small className="sub-status-note">{daysRemaining} {daysRemaining === 1 ? "day" : "days"} left</small>}
                          {(isPending || isFailed) && sub.createdAt && <small className="sub-status-note">Attempt: {subDate(sub.createdAt)}</small>}
                        </div>
                        <div className="sub-mobile-billing">
                          <PlanDates record={sub} />
                          <PaymentCell record={sub} />
                        </div>

                        <div className="sub-mobile-card-foot">
                          <span className="sub-date-meta">#{itemIndex}</span>
                          <div className="sub-actions-wrap" style={{ width: "auto", margin: 0 }}>
                            <button
                              className="icon-btn view"
                              onClick={() => openDetails(sub)}
                              title="View Subscription Details"
                            >
                              <Eye size={15} />
                            </button>
                            {isActive ? (
                              <button
                                className="icon-btn del"
                                onClick={() => handleCancelSubscription(sub)}
                                title="Cancel Subscription"
                              >
                                <Ban size={15} />
                              </button>
                            ) : (
                              <button
                                className="icon-btn del"
                                onClick={() => handleDeleteSubscription(sub)}
                                title="Delete Subscription Record"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {/* Pagination Bar */}
            <div className="sub-pagination-bar">
              <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                Showing <strong style={{ color: "var(--text)" }}>{paginatedSubs.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0}</strong> to <strong style={{ color: "var(--text)" }}>{Math.min(currentPage * ITEMS_PER_PAGE, filteredSubs.length)}</strong> of <strong style={{ color: "var(--text)" }}>{filteredSubs.length}</strong> subscriptions
              </span>

              <div className="sub-pagination-controls">
                <button
                  className="btn btn-ghost"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  style={{ padding: "5px 12px", fontSize: "0.78rem" }}
                >
                  <ChevronLeft size={14} /> Previous
                </button>
                <span style={{ fontSize: "0.8rem", color: "var(--text-soft)", padding: "0 4px" }}>
                  Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
                </span>
                <button
                  className="btn btn-ghost"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  style={{ padding: "5px 12px", fontSize: "0.78rem" }}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* =========================================================================
          VIEW SUBSCRIPTION DETAILS MODAL (Consistent .user-profile-modal layout)
          ========================================================================= */}
      {viewSub && createPortal(
        <div className="modal-overlay sub-detail-overlay" onClick={() => setViewSub(null)}>
          <div className="user-profile-modal sub-view-modal" role="dialog" aria-modal="true" aria-labelledby="subscription-detail-title" onClick={e => e.stopPropagation()} style={{ maxWidth: 520, padding: 0 }}>
            {/* Modal Header */}
            <div className="up-min-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: "rgba(255, 209, 26, 0.14)",
                  border: "1px solid rgba(255, 209, 26, 0.35)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--primary)"
                }}>
                  <CreditCard size={16} />
                </div>
                <div>
                  <h3 className="up-min-title" id="subscription-detail-title">Subscription Overview</h3>
                  <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", margin: 0 }}>
                    Ref: {viewSub._id.slice(-8).toUpperCase()}
                  </p>
                </div>
              </div>
              <button className="up-min-close" onClick={() => setViewSub(null)} title="Close">
                <X size={16} />
              </button>
            </div>

            {/* Subscriber Preview Card */}
            <div className="up-min-user-card">
              <img 
                className="up-min-avatar"
                src={
                  viewSub.user?.profileImage || viewSub.user?.profilePic || viewSub.user?.avatar
                    ? getImageUrl(viewSub.user?.profileImage || viewSub.user?.profilePic || viewSub.user?.avatar)
                    : getInitialsAvatar(viewSub.user?.name || viewSub.user?.email || "Subscriber")
                } 
                alt={viewSub.user?.name || "Subscriber"}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = getInitialsAvatar(viewSub.user?.name || viewSub.user?.email || "Subscriber");
                }}
              />
              <div className="up-min-user-meta">
                <div className="up-min-name-row">
                  <h4 className="up-min-name">{viewSub.user?.name || "Unnamed Subscriber"}</h4>
                  <span className="sub-plan-badge" style={{ fontSize: "0.68rem" }}>
                    {viewSub.plan?.name || viewSub.plan || "Plan"}
                  </span>
                </div>
                <p className="up-min-email">{viewSub.user?.email || viewSub.user?.phone || "No contact info"}</p>
              </div>
            </div>

            <nav className="sub-detail-nav" aria-label="Subscription details">
              <button type="button" aria-pressed={detailTab === "overview"} onClick={() => setDetailTab("overview")}>Overview</button>
              <button type="button" aria-pressed={detailTab === "history"} onClick={() => setDetailTab("history")}>Pass History</button>
            </nav>
            <div className="sub-detail-scroll" key={detailTab}>
              {detailTab === "history" ? <PassHistory subscriberId={viewSub.user?._id} rows={subs} /> : <div className="up-min-list">
              <div className="up-min-row">
                <span className="up-min-label">Access Status</span>
                <span className="up-min-val">
                  <span className={`badge ${viewSub.status === "active" && new Date(viewSub.endDate) > new Date() ? "badge-active" : viewSub.status === "cancelled" ? "badge-cancelled" : "badge-expired"}`}>
                    {statusLabel(viewSub)}
                  </span>
                </span>
              </div>

              <div className="up-min-row">
                <span className="up-min-label">Amount Paid</span>
                <span className="up-min-val" style={{ color: "var(--primary)", fontWeight: 700 }}>
                  {amountPaid(viewSub)} <small>· {paymentLabel(viewSub)}</small>
                </span>
              </div>

              <div className="up-min-row">
                <span className="up-min-label">Start Date</span>
                <span className="up-min-val">
                  {subDate(startOfPlan(viewSub))}
                </span>
              </div>

              <div className="up-min-row">
                <span className="up-min-label">Expiry Date</span>
                <span className="up-min-val">
                  {viewSub.endDate ? new Date(viewSub.endDate).toLocaleDateString("en-IN", { day: 'numeric', month: 'short', year: 'numeric' }) : "—"}
                </span>
              </div>

              {(viewSub.voucherCode || viewSub.promoCode) && (
                <div className="up-min-row">
                  <span className="up-min-label">Promo / Voucher</span>
                  <span className="up-min-val mono">
                    {viewSub.voucherCode ? `🎟️ ${viewSub.voucherCode}` : `🏷️ ${viewSub.promoCode}`}
                  </span>
                </div>
              )}

              {viewSub.subscriptionId && (
                <div className="up-min-row">
                  <span className="up-min-label">Order ID</span>
                  <span className="up-min-val mono">
                    {viewSub.subscriptionId}
                    <button 
                      className="up-min-copy-btn" 
                      onClick={() => handleCopy(viewSub.subscriptionId, "modal-order")}
                      title="Copy Order ID"
                    >
                      {copiedKey === "modal-order" ? <CheckCheck size={13} style={{ color: "var(--green)" }} /> : <Copy size={13} />}
                    </button>
                  </span>
                </div>
              )}

              {viewSub.paymentId && (
                <div className="up-min-row">
                  <span className="up-min-label">Payment ID</span>
                  <span className="up-min-val mono">
                    {viewSub.paymentId}
                    <button 
                      className="up-min-copy-btn" 
                      onClick={() => handleCopy(viewSub.paymentId, "modal-pay")}
                      title="Copy Payment ID"
                    >
                      {copiedKey === "modal-pay" ? <CheckCheck size={13} style={{ color: "var(--green)" }} /> : <Copy size={13} />}
                    </button>
                  </span>
                </div>
              )}
              </div>}
            </div>

            {/* Modal Footer Actions */}
            <div className="up-min-foot">
              <div className="up-min-actions">
                {viewSub.status === "active" && new Date(viewSub.endDate) > new Date() && (
                  <button
                    type="button"
                    className="up-min-btn-del"
                    onClick={() => handleCancelSubscription(viewSub)}
                  >
                    <Ban size={13} /> Cancel Sub
                  </button>
                )}
              </div>

              <button 
                type="button" 
                className="up-min-btn-close"
                onClick={() => setViewSub(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>, document.body
      )}

      {/* =========================================================================
          CUSTOM SLEEK CONFIRMATION / ALERT DIALOG POPUP
          ========================================================================= */}
      {dialog.isOpen && createPortal(
        <div className="modal-overlay confirm-overlay" onClick={() => setDialog(prev => ({ ...prev, isOpen: false }))}>
          <div className="confirm-modal-box" onClick={e => e.stopPropagation()}>
            <div className={`confirm-icon-badge ${dialog.type}`}>
              {dialog.type === "danger" ? <AlertCircle size={24} /> : dialog.type === "warning" ? <Shield size={24} /> : <CheckCircle size={24} />}
            </div>
            <h3 className="confirm-title">{dialog.title}</h3>
            <p className="confirm-message">{dialog.message}</p>
            <div className="confirm-actions">
              {dialog.showCancel && (
                <button 
                  className="confirm-btn-cancel"
                  onClick={() => setDialog(prev => ({ ...prev, isOpen: false }))}
                >
                  {dialog.cancelText || "Cancel"}
                </button>
              )}
              <button 
                className={dialog.type === "danger" ? "confirm-btn-danger" : "btn btn-primary"}
                style={{ flex: 1, padding: "9px 16px", borderRadius: 10, fontSize: "0.82rem", fontWeight: 600 }}
                onClick={() => {
                  if (dialog.onConfirm) dialog.onConfirm();
                  setDialog(prev => ({ ...prev, isOpen: false }));
                }}
              >
                {dialog.confirmText || "Confirm"}
              </button>
            </div>
          </div>
        </div>, document.body
      )}
    </div>
  );
}