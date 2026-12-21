// Use the same Indian calendar day as the dashboard displays, regardless of server TZ.
const DAY = 24 * 60 * 60 * 1000;
const IST = 330 * 60 * 1000;

async function getPaidTotals(Payment, now = new Date()) {
  const local = new Date(now.getTime() + IST);
  const y = local.getUTCFullYear(), m = local.getUTCMonth(), d = local.getUTCDate();
  const date = (year, month, day) => new Date(Date.UTC(year, month, day) - IST);
  const today = date(y, m, d);
  const yesterday = new Date(today.getTime() - DAY);
  const week = new Date(today.getTime() - mondayOffset(local.getUTCDay()) * DAY);
  const month = date(y, m, 1);
  const inRange = (from, until, endOperator = "$lte") => ({ $sum: { $cond: [
    { $and: [{ $gte: ["$paidAt", from] }, { [endOperator]: ["$paidAt", until] }] }, "$amount", 0,
  ] } });
  const [row] = await Payment.aggregate([
    { $match: { ...paidFilter(), $or: [{ paidAt: null }, { paidAt: { $type: "date", $lte: now } }] } },
    { $group: {
      _id: null,
      totalIncome: { $sum: "$amount" },
      todayIncome: inRange(today, now),
      yesterdayIncome: inRange(yesterday, today, "$lt"),
      weeklyIncome: inRange(week, now),
      monthlyIncome: inRange(month, now),
      undatedPayments: { $sum: { $cond: [{ $eq: [{ $type: "$paidAt" }, "date"] }, 0, 1] } },
    } },
  ]);
  // Undated successes contribute to all-time totals, but cannot be assigned to any date range.
  const { totalIncome = 0, todayIncome = 0, yesterdayIncome = 0, weeklyIncome = 0, monthlyIncome = 0, undatedPayments = 0 } = row ?? {};
  return { totalIncome, todayIncome, yesterdayIncome, weeklyIncome, monthlyIncome, undatedPayments };
}

const TIME_ZONE = "Asia/Kolkata";
const REVENUE_PERIODS = ["today", "yesterday", "week", "month", "year", "all"];
const HOUR = 60 * 60 * 1000;
const mondayOffset = (day) => (day + 6) % 7;
const paidFilter = () => ({ status: "success", currency: "INR", amount: { $gt: 0 } });
const utcDay = (year, month, day = 1) => Date.UTC(year, month, day);
const keyFor = (time, unit) => new Date(time).toISOString().slice(0, { hour: 13, day: 10, month: 7, year: 4 }[unit]);
const addBucket = (time, unit) => {
  if (unit === "hour") return time + HOUR;
  if (unit === "day") return time + DAY;
  const date = new Date(time);
  return unit === "month"
    ? utcDay(date.getUTCFullYear(), date.getUTCMonth() + 1)
    : utcDay(date.getUTCFullYear() + 1, 0);
};

function getRevenueRange(period, now) {
  const clock = now.getTime() + IST;
  const local = new Date(clock);
  const y = local.getUTCFullYear(), m = local.getUTCMonth();
  const today = utcDay(y, m, local.getUTCDate());
  const monday = today - mondayOffset(local.getUTCDay()) * DAY;
  switch (period) {
    case "today": return { start: today, end: today + DAY, unit: "hour" };
    case "yesterday": return { start: today - DAY, end: today, unit: "hour" };
    case "week": return { start: monday, end: monday + 7 * DAY, unit: "day" };
    case "month": return { start: utcDay(y, m), end: utcDay(y, m + 1), unit: "day" };
    case "year": return { start: utcDay(y, 0), end: utcDay(y + 1, 0), unit: "month" };
    case "all": return { start: null, end: null, unit: "month" };
    default: throw new RangeError("Unknown revenue period");
  }
}

const money = (num) => Number(num.toFixed(2));

async function getRevenueSeries(Payment, period, now = new Date()) {
  const range = getRevenueRange(period, now);
  const clock = now.getTime() + IST;
  const dates = { $type: "date", $lte: now };
  if (range.start !== null) {
    dates.$gte = new Date(range.start - IST);
    dates.$lt = new Date(range.end - IST);
  }
  const format = { hour: "%Y-%m-%dT%H", day: "%Y-%m-%d", month: "%Y-%m" }[range.unit];
  const groupByPeriod = [
    { $match: { paidAt: dates } },
    { $group: {
      _id: { $dateToString: { date: "$paidAt", format, timezone: TIME_ZONE } },
      amount: { $sum: "$amount" },
      count: { $sum: 1 },
    } },
    { $sort: { _id: 1 } },
  ];
  const pipeline = period === "all"
    ? [
      { $match: paidFilter() },
      { $facet: {
        dated: groupByPeriod,
        undated: [
          { $match: { paidAt: null } },
          { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ],
      } },
    ]
    : [{ $match: { ...paidFilter(), paidAt: dates } }, ...groupByPeriod.slice(1)];
  const result = await Payment.aggregate(pipeline);
  let rows = period === "all" ? result[0]?.dated || [] : result;
  const undated = period === "all" ? result[0]?.undated?.[0] : null;
  let { start, end, unit } = range;
  const firstDatedKey = period === "all" ? rows[0]?._id : null;

  if (period === "all" && firstDatedKey) {
    start = Date.parse(firstDatedKey + "-01T00:00:00Z");
    const first = new Date(start), last = new Date(clock);
    if ((last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() >= 24) {
      const years = new Map();
      for (const row of rows) {
        const key = row._id.slice(0, 4);
        const entry = years.get(key) || { _id: key, amount: 0, count: 0 };
        entry.amount += row.amount; entry.count += row.count;
        years.set(key, entry);
      }
      rows = [...years.values()];
      unit = "year";
      start = utcDay(first.getUTCFullYear(), 0);
    }
    end = addBucket(unit === "year"
      ? utcDay(last.getUTCFullYear(), 0)
      : utcDay(last.getUTCFullYear(), last.getUTCMonth()), unit);
  }
  const totals = rows.reduce((memo, row) => ({
    amount: memo.amount + row.amount, count: memo.count + row.count,
  }), { amount: undated?.amount || 0, count: undated?.count || 0 });
  const indexed = new Map(rows.map((row) => [row._id, row]));
  const points = [];
  for (let time = start; time !== null && time < end; time = addBucket(time, unit)) {
    const key = keyFor(time, unit);
    const row = indexed.get(key);
    points.push({ key, amount: time > clock ? null : money(row?.amount ?? 0), count: time > clock ? null : row?.count ?? 0 });
  }
  return {
    period, unit, timeZone: TIME_ZONE, currency: "INR",
    startDate: range.start !== null ? keyFor(range.start, "day") : firstDatedKey ? firstDatedKey + "-01" : null,
    endDate: range.end !== null ? keyFor(range.end - DAY, "day") : keyFor(clock, "day"),
    amount: money(totals.amount), paymentCount: totals.count,
    undatedPayments: undated?.count || 0, undatedAmount: money(undated?.amount || 0),
    points,
  };
}

async function getRegistrationTotals(User, now = new Date()) {
  const today = new Date(getRevenueRange("today", now).start - IST);
  const yesterday = new Date(today.getTime() - DAY);
  const [todayRegistration, yesterdayRegistration, totalRegistration] = await Promise.all([
    User.countDocuments({ createdAt: { $gte: today, $lte: now } }),
    User.countDocuments({ createdAt: { $gte: yesterday, $lt: today } }),
    User.countDocuments(),
  ]);
  return { todayRegistration, yesterdayRegistration, totalRegistration };
}

const SIGNUP_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SIGNUP_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function getSignupSnapshot(User, period, now = new Date()) {
  const clock = now.getTime() + IST;
  const local = new Date(clock);
  const year = local.getUTCFullYear();
  const today = utcDay(year, local.getUTCMonth(), local.getUTCDate());
  const yesterday = today - DAY;
  const sunday = today - local.getUTCDay() * DAY;
  const unit = period === "yearly" ? "year" : period === "monthly" ? "month" : "day";
  const start = unit === "day" ? sunday : utcDay(unit === "year" ? year - 4 : year, 0);
  const end = unit === "day" ? sunday + 7 * DAY : utcDay(year + 1, 0);
  const actual = (time) => new Date(time - IST);
  const bucketKey = (format) => ({
    $dateToString: { date: "$createdAt", timezone: TIME_ZONE, format },
  });
  const byDate = (format) => ({ $group: { _id: bucketKey(format), users: { $sum: 1 } } });
  const [counts] = await User.aggregate([
    { $match: { createdAt: { $gte: actual(Math.min(start, yesterday)), $lte: now } } },
    { $facet: {
      chart: [
        { $match: { createdAt: { $gte: actual(start), $lt: actual(end) } } },
        byDate({ day: "%Y-%m-%d", month: "%Y-%m", year: "%Y" }[unit]),
      ],
      recent: [
        { $match: { createdAt: { $gte: actual(yesterday) } } },
        byDate("%Y-%m-%d"),
      ],
    } },
  ]);
  const chart = new Map((counts?.chart ?? []).map(({ _id, users }) => [_id, users]));
  const recent = new Map((counts?.recent ?? []).map(({ _id, users }) => [_id, users]));
  const data = [];
  for (let time = start; time < end; time = addBucket(time, unit)) {
    const date = new Date(time);
    const key = keyFor(time, unit);
    const day = unit === "day" ? SIGNUP_WEEKDAYS[date.getUTCDay()]
      : unit === "month" ? SIGNUP_MONTHS[date.getUTCMonth()] : key;
    data.push({ key, day, label: day, users: chart.get(key) ?? 0, isFuture: time > clock });
  }
  const todayDate = keyFor(today, "day"), yesterdayDate = keyFor(yesterday, "day");
  return {
    data, timeZone: TIME_ZONE, asOf: now.toISOString(),
    startDate: keyFor(start, "day"), endDate: keyFor(end - DAY, "day"),
    registrations: {
      todayDate, yesterdayDate,
      todayRegistration: recent.get(todayDate) ?? 0,
      yesterdayRegistration: recent.get(yesterdayDate) ?? 0,
    },
  };
}

module.exports = { getPaidTotals, getRegistrationTotals, getSignupSnapshot, getRevenueRange, getRevenueSeries, REVENUE_PERIODS };
