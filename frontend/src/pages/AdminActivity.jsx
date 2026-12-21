import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import API from "../api/axios";
import "./AdminActivity.css";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});
const labels = { SIGNUP: "Signup", LOGIN: "Login", ACCOUNT: "Account request" };

export default function AdminActivity() {
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const key = filter + ":" + page + ":" + refresh;
  const current = result?.key === key ? result : null;
  const reload = useCallback(() => setRefresh(value => value + 1), []);
  useEffect(() => {
    window.addEventListener("admin-activity-updated", reload);
    return () => window.removeEventListener("admin-activity-updated", reload);
  }, [reload]);
  useEffect(() => {
    const controller = new AbortController();
    API.get("/admin/activity", { params: { status: filter, page }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data?.success !== true || !Array.isArray(data.data) || !Number.isSafeInteger(data.total)) {
          throw new Error("Invalid admin activity");
        }
        if (page > 1 && data.total <= (page - 1) * data.limit) {
          setPage(Math.max(1, Math.ceil(data.total / data.limit)));
          return;
        }
        setResult({ key, rows: data.data, total: data.total, limit: data.limit });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key, failed: true });
      });
    return () => controller.abort();
  }, [key, filter, page]);
  const mark = async (id) => {
    setBusy(id);
    setError("");
    try {
      const { data } = await API.patch(id === "all" ? "/admin/activity/mark-all-read" : "/admin/activity/" + encodeURIComponent(id) + "/read");
      if (data?.success !== true) throw new Error("Activity update failed");
      window.dispatchEvent(new Event("admin-activity-updated"));
    } catch {
      setError("Could not update read status. Try again.");
    } finally {
      setBusy("");
    }
  };
  const pages = Math.max(1, Math.ceil((current?.total || 0) / (current?.limit || 20)));
  return (
    <section className="admin-activity-page">
      <header className="admin-activity-header">
        <span className="admin-activity-symbol"><Bell size={19} /></span>
        <div><h1>Admin Activity</h1><p>Signups, logins and account deletion activity from the last 30 days.</p></div>
        <div className="admin-activity-actions">
          <Link to="/dashboard/notifications">Broadcast history</Link>
          <button type="button" onClick={reload}><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>
      <div className="admin-activity-card">
        <div className="admin-activity-toolbar">
          <div role="group" aria-label="Activity filter">
            {["all", "unread"].map(value => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setPage(1); setFilter(value); }}>
                {value === "all" ? "All activity" : "Unread"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => mark("all")} disabled={Boolean(busy) || !current?.total}>
            <CheckCheck size={16} /> Mark all read
          </button>
        </div>
        {error && <p className="admin-activity-empty" role="alert">{error}</p>}
        {!current ? <p className="admin-activity-empty" role="status">Loading activity...</p>
          : current.failed ? <p className="admin-activity-empty" role="alert">Could not load admin activity. Try Refresh.</p>
          : !current.rows.length ? <p className="admin-activity-empty">{filter === "unread" ? "No unread activity." : "No admin activity recorded yet."}</p>
          : current.rows.map(row => (
            <article className="admin-activity-row" key={row._id}>
              <div><h2>{row.title}{!row.isRead && <span className="admin-activity-unread">Unread</span>}</h2><p>{row.message} <Link to={row.type === "ACCOUNT" ? "/dashboard/delete-account-requests" : "/dashboard/users"}>{row.type === "ACCOUNT" ? "View requests" : "View users"}</Link></p></div>
              <div className="admin-activity-meta"><span>{labels[row.type] || "Activity"}</span><time>{dateFormat.format(new Date(row.createdAt))} IST</time></div>
              {!row.isRead ? <button type="button" disabled={Boolean(busy)} onClick={() => mark(row._id)} aria-label={"Mark read: " + row.title}><Check size={16} /></button> : <span />}
            </article>
          ))}
        {current?.total > 0 && <footer className="admin-activity-toolbar">
          <span>{current.total.toLocaleString("en-IN")} {filter === "unread" ? "unread" : "records"}</span>
          <div className="admin-activity-pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
            <span>{page} / {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
          </div>
        </footer>}
      </div>
    </section>
  );
}
