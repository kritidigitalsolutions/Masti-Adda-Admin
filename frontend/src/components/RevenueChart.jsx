import { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BarChart3, LineChart, Wallet, RefreshCw } from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import API from "../api/axios";
import "./RevenueChart.css";

const TREND_COLOR = "#FFD11A";
const PERIODS = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["week", "Week"],
  ["month", "Month"], ["year", "Year"], ["all", "All time"],
];
const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const COMPACT = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const COUNT = new Intl.NumberFormat("en-IN");
const dayFormat = (options) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" });
const SHORT_DATE = dayFormat({ month: "short", day: "numeric" });
const FULL_DATE = dayFormat({ year: "numeric", month: "short", day: "numeric" });
const WEEKDAY = dayFormat({ weekday: "short" });
const MONTH = dayFormat({ month: "short" });
const MONTH_YEAR = dayFormat({ month: "short", year: "numeric" });
const getDate = (date) => new Date(date + "T00:00:00Z");
const formatHour = (key) => key.slice(-2) + ":00";
function tickLabel(key, unit, period) {
  if (unit === "hour") return formatHour(key);
  if (unit === "year") return key;
  if (unit === "month") return (period === "year" ? MONTH : MONTH_YEAR).format(getDate(key + "-01"));
  if (period === "week") return WEEKDAY.format(getDate(key));
  return SHORT_DATE.format(getDate(key));
}
function fullLabel(key, unit) {
  if (unit === "hour") return SHORT_DATE.format(getDate(key.slice(0, 10))) + " · " + formatHour(key);
  if (unit === "month") return MONTH_YEAR.format(getDate(key + "-01"));
  if (unit === "year") return key;
  return FULL_DATE.format(getDate(key));
}
function RevenueTooltip({ active, payload, unit }) {
  const row = payload?.[0]?.payload;
  if (!active || !row || row.amount === null) return null;
  return (
    <div className="ch-tooltip rev-tooltip">
      <p className="ch-tooltip-label">{fullLabel(row.key, unit)}</p>
      <p className="ch-tooltip-val"><span className="ch-tooltip-dot"></span>{INR.format(row.amount)}</p>
      <small>{COUNT.format(row.count)} successful {row.count === 1 ? "payment" : "payments"}</small>
    </div>
  );
}

export default function RevenueChart({ revision }) {
  const reduceMotion = useReducedMotion();
  const gradientId = useId();
  const [period, setPeriod] = useState("today");
  const [chart, setChart] = useState("line");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const finish = (data) => {
      if (!controller.signal.aborted) setResult({ period, revision, retry, data });
    };
    API.get("/admin/subscription/revenue-series", { params: { period }, signal: controller.signal })
      .then(({ data }) => {
        const value = data?.data;
        finish(data?.success && value?.period === period && value.currency === "INR" &&
          Array.isArray(value.points) && Number.isFinite(value.amount) &&
          Number.isSafeInteger(value.paymentCount) ? value : null);
      })
      .catch(() => finish(null));
    return () => controller.abort();
  }, [period, revision, retry]);

  const loading = result?.period !== period || result.revision !== revision || result.retry !== retry;
  const data = loading ? null : result.data;
  const plotted = data?.points.some(({ count }) => count > 0);
  const plottedCount = data?.points.filter(({ amount }) => amount !== null).length ?? 0;
  const dateRange = !data ? "" : period === "all" ? "All recorded payments"
    : data.startDate === data.endDate ? FULL_DATE.format(getDate(data.startDate))
      : SHORT_DATE.format(getDate(data.startDate)) + " to " + FULL_DATE.format(getDate(data.endDate));
  const Chart = chart === "bar" ? BarChart : AreaChart;
  const animation = { isAnimationActive: !reduceMotion, animationDuration: 480, animationEasing: "ease-out" };

  return (
    <section className="content-box rev-panel" aria-labelledby="revenue-title">
      <header className="rev-header">
        <div className="rev-title">
          <div className="rev-icon"><Wallet size={17} aria-hidden="true" /></div>
          <div>
            <h2 id="revenue-title">Revenue</h2>
            <p>Successful INR payments</p>
          </div>
        </div>
        <div className="rev-switch" role="group" aria-label="Revenue chart type">
          {[["line", LineChart, "Line"], ["bar", BarChart3, "Bar"]].map(([key, Icon, label]) => (
            <button key={key} type="button" aria-pressed={chart === key} onClick={() => setChart(key)}>
              {chart === key && <motion.span aria-hidden="true" className="rev-switch-pill"
                layoutId="revenue-view-pill" transition={{ duration: reduceMotion ? 0 : 0.2 }} />}
              <Icon size={14} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </header>
      <div className="rev-toolbar">
        <div className="rev-summary" aria-live="polite">
          <div className="rev-kpis">
            <strong className="rev-total">{loading ? "\u2026" : data ? INR.format(data.amount) : "Unavailable"}</strong>
            {data && <span className="rev-meta">{COUNT.format(data.paymentCount)} successful {data.paymentCount === 1 ? "payment" : "payments"}</span>}
          </div>
        </div>
        <div className="rev-filters" role="group" aria-label="Revenue date range">
          {PERIODS.map(([key, label]) => <button key={key} type="button"
            aria-label={key === "week" ? "Week (Monday to Sunday)" : label}
            aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>)}
        </div>
      </div>
      <p className="rev-period">{dateRange ? dateRange + " \u00b7 " : ""}IST{period === "week" ? " \u00b7 Mon\u2013Sun" : ""}</p>
      <div className="rev-plot" role="region" aria-label="Revenue chart" aria-busy={loading}>
        {loading ? <div className="rev-empty" role="status">Loading revenue…</div>
          : !data ? <div className="rev-empty" role="status">
            <strong>Revenue couldn’t be loaded</strong>
            <button className="btn btn-ghost" onClick={() => setRetry((n) => n + 1)}><RefreshCw size={14} /> Retry</button>
          </div> : !plotted ? <div className="rev-empty">
            <strong>{data.paymentCount ? "No dated payments to plot" : "No successful payments in this period"}</strong>
            <span>{data.paymentCount ? "Undated payments are included in the total above." : "Confirmed payments will appear here."}</span>
          </div> : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <Chart key={period + ":" + chart} data={data.points} margin={{ top: 9, right: 14, left: 0, bottom: 1 }} accessibilityLayer>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={TREND_COLOR} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={TREND_COLOR} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="key" stroke="var(--text-muted)" tickFormatter={(key) => tickLabel(key, data.unit, period)}
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }} minTickGap={14}
                  tickMargin={7} axisLine={false} tickLine={false} />
                <YAxis stroke="var(--text-muted)" width={48} tickCount={4} tickFormatter={(n) => "₹" + COMPACT.format(n)} domain={[0, "auto"]}
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip content={<RevenueTooltip unit={data.unit} />} cursor={chart === "line" ? { stroke: "var(--border2)", strokeWidth: 1 } : { fill: "var(--rev-fill)" }} />
                {chart === "bar"
                  ? <Bar dataKey="amount" name="Revenue" fill={TREND_COLOR} radius={[6, 6, 0, 0]} maxBarSize={36} {...animation} />
                  : <Area type="monotone" dataKey="amount" name="Revenue" stroke={TREND_COLOR}
                    strokeWidth={2.5} fill={"url(#" + gradientId + ")"} connectNulls={false}
                    dot={plottedCount === 1 ? { r: 4, fill: "var(--rev-accent)" } : false}
                    activeDot={{ r: 5, fill: TREND_COLOR, stroke: "var(--bg2)", strokeWidth: 2 }} {...animation} />}
              </Chart>
            </ResponsiveContainer>
          )}
      </div>
      {!!data?.undatedPayments && <p className="rev-note">
        {INR.format(data.undatedAmount)} from {COUNT.format(data.undatedPayments)} undated {data.undatedPayments === 1 ? "payment is" : "payments are"} included in the total but not plotted.
      </p>}
    </section>
  );
}
