import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import API, { BASE_URL } from "../api/axios";
import { getInitialsAvatar } from "../utils/avatar";
import "./Dashboard.css";
import RevenueChart from "../components/RevenueChart";
import {
  LayoutDashboard,
  Users,
  Film,
  TrendingUp,
  RefreshCw,
  BadgeCheck,
  UserX,
  Clock3,
  Sun,
  CalendarDays,
  CalendarRange,
  CalendarClock,
  Wallet,
  PieChart as PieChartIcon,
  CreditCard,
  UserPlus
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend
} from "recharts";

const CHART_COLORS = ["#FF5E1E", "#FF2A6D", "#10B981", "#3B82F6", "#8B5CF6"];

function MinimalChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  const count = point?.users;
  if (!isCount(count)) return null;
  const date = point.key?.length === 10 ? shortDate(point.key) : null;
  return (
    <div className="ch-tooltip">
      <p className="ch-tooltip-label">{date ? `${label}, ${date} (IST)` : label}</p>
      <p className="ch-tooltip-val">
        <span className="ch-tooltip-dot"></span>
        {count.toLocaleString("en-IN")} {count === 1 ? "User" : "Users"}
      </p>
    </div>
  );
}

const CONTENT_TYPES = [["movies", "Movies"], ["series", "Series"], ["microdramas", "Microdramas"]];
const numberFormat = new Intl.NumberFormat("en-IN");
const moneyFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const signupDateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const shortDate = (date) => signupDateFormat.format(new Date(`${date}T00:00:00Z`));
const isDateKey = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isAmount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const metric = (value, loading, formatter = numberFormat) => loading ? "…" :
  isAmount(value) ? formatter.format(value) : "Unavailable";

function apiData(response) {
  if (response?.data?.success !== true) throw new Error("Unexpected dashboard response");
  return response.data;
}

function getAvatar(user) {
  const image = user.profileImage || user.profilePic || user.avatar || user.photo;
  if (!image || typeof image !== "string") return getInitialsAvatar(user.name || user.email || "");
  return /^https?:\/\//i.test(image) ? image : BASE_URL + "/" + image.replace(/^\/+/, "");
}

const ACCOUNT_STATES = { active: ["Active", "badge-active"], blocked: ["Blocked", "badge-blocked"] };
function AccountStatus({ user }) {
  const [label, cssClass] = ACCOUNT_STATES[String(user.status || "").toLowerCase()] ?? ["Unknown", ""];
  return <span className={"badge " + cssClass}>{label}</span>;
}

export default function Dashboard() {
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState("weekly");
  const [growth, setGrowth] = useState(null);
  const [revision, setRevision] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const controller = new AbortController();
    const request = (path) => API.get(path, { signal: controller.signal }).then(apiData);
    const requests = {
      accounts: request("/admin/users?page=1&limit=5"),
      content: request("/admin/content/stats").then((r) => r.stats),
      subscriptions: request("/admin/subscription/dashboard-stats").then((r) => r.data),
      payments: request("/admin/subscription/paid-income-stats").then((r) => r.data),
    };
    const keys = Object.keys(requests);
    Promise.allSettled(Object.values(requests)).then((results) => {
      if (controller.signal.aborted) return;
      setStats(Object.fromEntries(results.map((result, i) => [keys[i], result.status === "fulfilled" ? result.value : null])));
      setLoading(false);
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    let latestRequest = 0;
    const load = () => {
      const request = ++latestRequest;
      const finish = (snapshot) => {
        if (request === latestRequest && !controller.signal.aborted) setGrowth({ timeframe, revision, snapshot });
      };
      API.get("/admin/user/growth", { params: { period: timeframe }, signal: controller.signal })
        .then(apiData)
        .then((snapshot) => {
          const { data, registrations, startDate, endDate } = snapshot;
          const valid = Array.isArray(data) && data.every((row) => typeof row?.day === "string" && isCount(row.users))
            && isCount(registrations?.todayRegistration) && isCount(registrations?.yesterdayRegistration)
            && isDateKey(registrations?.todayDate) && isDateKey(registrations?.yesterdayDate)
            && isDateKey(startDate) && isDateKey(endDate);
          finish(valid ? snapshot : null);
        })
        .catch(() => finish(null));
    };
    load();
    // Refresh both signup views together, but only while the dashboard is visible.
    const refreshIfVisible = () => { if (document.visibilityState === "visible") load(); };
    const interval = window.setInterval(refreshIfVisible, 60000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [timeframe, revision]);

  const refresh = () => { setLoading(true); setRevision((value) => value + 1); };
  const growthLoading = growth?.timeframe !== timeframe || growth.revision !== revision;
  // Keep the previous plot and its date range paired until the next response is ready.
  const signupSnapshot = growth?.snapshot;
  const growthRange = signupSnapshot && (growth.timeframe === "weekly"
    ? `${shortDate(signupSnapshot.startDate)} to ${shortDate(signupSnapshot.endDate)} | Sun-Sat (IST)`
    : growth.timeframe === "monthly"
      ? `Jan to Dec ${signupSnapshot.startDate.slice(0, 4)} (IST)`
      : `${signupSnapshot.startDate.slice(0, 4)} to ${signupSnapshot.endDate.slice(0, 4)} (IST)`);
  const GROWTH = signupSnapshot?.data.map((point) => ({ ...point, users: point.isFuture ? null : point.users }));
  const users = Array.isArray(stats.accounts?.users) ? stats.accounts.users : null;
  const totalUsersCount = isCount(stats.accounts?.total) ? stats.accounts.total : undefined;
  const subscriptionStats = stats.subscriptions || {};
  const registrationStats = signupSnapshot?.registrations || {};
  const incomeStats = stats.payments || {};
  const contentStats = CONTENT_TYPES.every(([key]) => isCount(stats.content?.[key]))
    ? CONTENT_TYPES.map(([key, name]) => ({ name, value: stats.content[key] })) : null;
  const totalContent = contentStats?.reduce((total, row) => total + row.value, 0);
  const PIE = contentStats?.filter((item) => item.value > 0) || [];
  const conversion = !loading && totalUsersCount > 0 && isCount(subscriptionStats.totalSubscribedUsers)
    ? Math.round(subscriptionStats.totalSubscribedUsers / totalUsersCount * 100) + "% with active access" : null;
  return (
    <div className="page-section dash-page">
      {/* ── Hero Header Banner ── */}
      <div className="pg-header dash-hero-banner">
        <div className="dash-hero-left">
          <div className="dash-hero-icon">
            <LayoutDashboard size={22} />
          </div>
          <div>
            <h1 className="pg-title">Dashboard Overview</h1>
            <p className="pg-sub">Registered users, content, active access and successful payments</p>
          </div>
        </div>
        <button className="btn btn-ghost dash-refresh-btn" onClick={refresh} disabled={loading}>
          <RefreshCw size={14} className={loading ? "spin-icon" : ""} />
          <span>{loading ? "Syncing..." : "Refresh"}</span>
        </button>
      </div>

      {/* ── Section 1: Executive KPI Grid (4 Columns Symmetrical) ── */}
      <div className="kpi-grid dash-kpi-grid">
        <div className="kpi-card accent-gold">
          <div className="kpi-header">
            <span className="kpi-label">Total Users</span>
            <div className="kpi-icon-badge icon-amber">
              <Users size={16} />
            </div>
          </div>
          <div className="kpi-value">{metric(totalUsersCount, loading)}</div>
          <div className="kpi-footer text-success">
            <TrendingUp size={13} />
            <span>{!loading && isCount(stats.accounts?.active) && isCount(stats.accounts?.blocked)
              ? numberFormat.format(stats.accounts.active) + " active · " + numberFormat.format(stats.accounts.blocked) + " blocked"
              : "All registered accounts"}</span>
          </div>
        </div>

        <div className="kpi-card accent-emerald">
          <div className="kpi-header">
            <span className="kpi-label">Subscribed Users</span>
            <div className="kpi-icon-badge icon-emerald">
              <BadgeCheck size={16} />
            </div>
          </div>
          <div className="kpi-value">{metric(subscriptionStats.totalSubscribedUsers, loading)}</div>
          <div className="kpi-footer text-muted">
            <span>{conversion || "Accounts with active access"}</span>
          </div>
        </div>

        <div className="kpi-card accent-blue">
          <div className="kpi-header">
            <span className="kpi-label">Content Library</span>
            <div className="kpi-icon-badge icon-blue">
              <Film size={16} />
            </div>
          </div>
          <div className="kpi-value">{metric(totalContent, loading)}</div>
          <div className="kpi-footer text-muted">
            <span>Movies, series and microdramas</span>
          </div>
        </div>

        <div className="kpi-card accent-pink">
          <div className="kpi-header">
            <span className="kpi-label">Successful Payments</span>
            <div className="kpi-icon-badge icon-pink">
              <Wallet size={16} />
            </div>
          </div>
          <div className="kpi-value">{metric(incomeStats.totalIncome, loading, moneyFormat)}</div>
          <div className="kpi-footer text-success">
            <TrendingUp size={13} />
            <span>All-time successful INR payments</span>
          </div>
        </div>
      </div>

      {/* ── Section 2: Symmetric Dual Metrics Grid ── */}
      <RevenueChart revision={revision} />

      <div className="dual-grid">
        {/* Registration & Subscriptions Breakdown */}
        <div className="content-box">
          <div className="box-header">
            <UserPlus size={16} className="box-icon text-gold" />
            <h3>User & Subscription Activity</h3>
          </div>
          <div className="stat-subgrid">
            <div className="sub-card">
              <div className="sub-icon"><Sun size={16} /></div>
              <div>
                <div className="sub-label">Today’s Signups (IST)</div>
                <div className="sub-val">{metric(registrationStats.todayRegistration, growthLoading && !signupSnapshot)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><CalendarDays size={16} /></div>
              <div>
                <div className="sub-label">Yesterday’s Signups (IST)</div>
                <div className="sub-val">{metric(registrationStats.yesterdayRegistration, growthLoading && !signupSnapshot)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><UserX size={16} /></div>
              <div>
                <div className="sub-label">Users Without Active Access</div>
                <div className="sub-val">{metric(subscriptionStats.totalNotSubscribedUsers, loading)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><Clock3 size={16} /></div>
              <div>
                <div className="sub-label">Expired Subscriptions</div>
                <div className="sub-val text-warning">{metric(subscriptionStats.expirySubscriptionCount, loading)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Financial Income Breakdown */}
        <div className="content-box accent-emerald">
          <div className="box-header">
            <CreditCard size={16} className="box-icon text-emerald" />
            <h3>Successful Payments Breakdown</h3>
          </div>
          {!loading && incomeStats.undatedPayments > 0 && <p className="pg-sub">{numberFormat.format(incomeStats.undatedPayments)} successful payment(s) lack a payment date and are only in the all-time total.</p>}
          <div className="stat-subgrid">
            <div className="sub-card">
              <div className="sub-icon"><Sun size={16} /></div>
              <div>
                <div className="sub-label">Today’s Payments (IST)</div>
                <div className="sub-val">{metric(incomeStats.todayIncome, loading, moneyFormat)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><CalendarDays size={16} /></div>
              <div>
                <div className="sub-label">Yesterday’s Payments (IST)</div>
                <div className="sub-val">{metric(incomeStats.yesterdayIncome, loading, moneyFormat)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><CalendarRange size={16} /></div>
              <div>
                <div className="sub-label">This Week (Mon–Sun)</div>
                <div className="sub-val">{metric(incomeStats.weeklyIncome, loading, moneyFormat)}</div>
              </div>
            </div>

            <div className="sub-card">
              <div className="sub-icon"><CalendarClock size={16} /></div>
              <div>
                <div className="sub-label">This Month (IST)</div>
                <div className="sub-val">{metric(incomeStats.monthlyIncome, loading, moneyFormat)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Section 3: Charts Row ── */}
      <div className="charts-row">
        {/* Area Chart - User Growth */}
        <div className="content-box">
          <div className="box-header box-header-between">
            <div className="box-header-title">
              <TrendingUp size={16} className="box-icon text-gold" />
              <h3>User Growth Trend</h3>
            </div>
            <div className="segmented-switch dash-timeframe-switch" role="group" aria-label="User growth period">
              {[
                { key: "weekly", label: "Weekly" },
                { key: "monthly", label: "Monthly" },
                { key: "yearly", label: "Yearly" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`segmented-switch-btn ${timeframe === item.key ? "active" : ""}`}
                  aria-pressed={timeframe === item.key}
                  onClick={() => setTimeframe(item.key)}
                >
                  {timeframe === item.key && (
                    <motion.div
                      layoutId="activeTimeframePill"
                      className="segmented-switch-active-bg"
                      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
                    />
                  )}
                  <span className="segmented-switch-btn-text">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="signup-growth-meta">
            <span>{growthRange || "Signup dates (IST)"}</span>
            <span role="status">{growthLoading && signupSnapshot ? "Updating..." : ""}</span>
          </div>
          <div className="chart-container">
            <div className="signup-growth-viewport" aria-busy={growthLoading}>
              {!GROWTH?.length ? (
                <div className="signup-growth-placeholder">{growthLoading ? "Loading signups..." : GROWTH ? "No signup history" : "Signup history unavailable"}</div>
              ) : <div className="signup-growth-plot" key={growth.timeframe}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={GROWTH} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dashGrowthGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#FFD11A" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#FFD11A" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="day"
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      interval={growth.timeframe === "monthly" ? "preserveStartEnd" : 0}
                    />
                    <YAxis
                      allowDecimals={false}
                      domain={[0, "auto"]}
                      stroke="var(--text-muted)"
                      tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<MinimalChartTip />} cursor={{ stroke: "var(--border2)", strokeWidth: 1 }} />
                    <Area
                      type="monotone"
                      dataKey="users"
                      isAnimationActive={false}
                      dot={GROWTH.filter((point) => point.users !== null).length === 1 ? { r: 4, fill: "#FFD11A" } : false}
                      stroke="#FFD11A"
                      strokeWidth={2.5}
                      fill="url(#dashGrowthGrad)"
                      activeDot={{ r: 5, fill: "#FFD11A", stroke: "var(--bg2)", strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>}
            </div>
          </div>
        </div>

        {/* Pie Chart - Content Split */}
        <div className="content-box accent-blue">
          <div className="box-header">
            <PieChartIcon size={16} className="box-icon text-emerald" />
            <h3>Content Split</h3>
          </div>
          <div className="chart-container">
            {loading || !totalContent ? (
              <div className="tbl-placeholder" style={{ padding: "60px 0" }}>
                {loading ? "Loading content…" : totalContent === 0 ? "No content in library yet" : "Content totals unavailable"}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={PIE} cx="50%" cy="45%"
                    innerRadius={48} outerRadius={72}
                    paddingAngle={4} dataKey="value" stroke="none">
                    {PIE.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border2)", borderRadius: 8, color: "var(--text)", fontSize: "0.8rem" }} />
                  <Legend iconType="circle" iconSize={7} formatter={v => <span style={{ color: "var(--text-soft)", fontSize: "0.78rem", fontWeight: 500 }}>{v}</span>} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* ── Section 4: Recent Users Table ── */}
      <div className="content-box">
        <div className="box-header">
          <Clock3 size={16} className="box-icon text-soft" />
          <h3>Recent User Signups</h3>
        </div>
        {loading ? (
          <div className="tbl-placeholder">Loading recent signups...</div>
        ) : !users?.length ? (
          <div className="tbl-placeholder">{users ? "No user signups found" : "Recent signups unavailable"}</div>
        ) : (
          <>
            <div className="tbl-wrap dash-recent-table">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: "50px" }}>#</th>
                    <th>User</th>
                    <th>Email</th>
                    <th>Joined Date</th>
                    <th style={{ textAlign: "right" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {users.slice(0, 5).map((u, i) => (
                    <tr key={u._id || i}>
                      <td className="text-muted">{i + 1}</td>
                      <td>
                        <div className="user-cell">
                          <div className="u-avatar">
                            <img
                              src={getAvatar(u)}
                              alt={u.name || "Name not set"}
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = getInitialsAvatar(u.name || u.email || "User");
                              }}
                            />
                          </div>
                          <span className="u-name">{u.name || "Name not set"}</span>
                        </div>
                      </td>
                      <td className="text-soft">{u.email}</td>
                      <td className="text-muted">{u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "N/A"}</td>
                      <td style={{ textAlign: "right" }}>
                        <AccountStatus user={u} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="dash-recent-mobile">
              {users.slice(0, 5).map((u, i) => (
                <div key={u._id || i} className="dash-recent-mobile-card">
                  <div className="dash-recent-mobile-top">
                    <div className="user-cell" style={{ minWidth: 0, flex: 1 }}>
                      <div className="u-avatar">
                        <img
                          src={getAvatar(u)}
                          alt={u.name || "Name not set"}
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = getInitialsAvatar(u.name || u.email || "User");
                          }}
                        />
                      </div>
                      <span className="u-name" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {u.name || "Name not set"}
                      </span>
                    </div>
                    <AccountStatus user={u} />
                  </div>
                  <div className="dash-recent-mobile-foot">
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {u.email || "No email"}
                    </span>
                    <span style={{ flexShrink: 0 }}>
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "N/A"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
