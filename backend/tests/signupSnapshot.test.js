const test = require("node:test");
const assert = require("node:assert/strict");
const { getSignupSnapshot, getRegistrationTotals, getRevenueRange } = require("../services/dashboardMetrics.service");

function signupFixture(isoDates) {
  const rows = isoDates.map((iso) => new Date(iso));
  let aggregates = 0;
  const filter = (dates, range) => dates.filter((date) => Object.entries(range ?? {}).every(([op, edge]) => {
    if (op === "$gte") return date >= edge;
    if (op === "$lt") return date < edge;
    if (op === "$lte") return date <= edge;
    throw new Error("Unexpected range operator " + op);
  }));
  return {
    get aggregates() { return aggregates; },
    countDocuments(query) { return Promise.resolve(filter(rows, query?.createdAt).length); },
    async aggregate([initial, facets]) {
      aggregates += 1;
      const selected = filter(rows, initial.$match.createdAt);
      return [Object.fromEntries(Object.entries(facets.$facet).map(([name, [match, group]]) => {
        const dateSpec = group.$group._id.$dateToString;
        assert.equal(dateSpec.timezone, "Asia/Kolkata");
        assert.equal(dateSpec.date, "$createdAt");
        assert.equal(group.$group.users.$sum, 1);
        const length = { "%Y-%m-%d": 10, "%Y-%m": 7, "%Y": 4 }[dateSpec.format];
        assert.ok(length);
        const counts = new Map();
        for (const date of filter(selected, match.$match.createdAt)) {
          const key = new Date(+date + 330 * 60000).toISOString().slice(0, length);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return [name, [...counts].map(([_id, users]) => ({ _id, users }))];
      }))];
    },
  };
}

test("Monday signup cards and Sun-Sat chart use identical IST boundaries", async () => {
  const now = new Date("2026-12-21T09:45:00.000Z");
  const source = signupFixture([
    "2026-12-19T18:29:59.999Z", // Saturday just before the week
    "2026-12-19T18:30:00.000Z", // Sunday IST
    "2026-12-20T18:29:59.999Z", // Sunday IST, still before Monday midnight
    "2026-12-20T18:30:00.000Z", // Monday IST despite Sunday UTC
    "2026-12-21T09:45:00.000Z", // current instant counts
    "2026-12-21T09:45:00.001Z", // future timestamp must not count
    "2026-12-22T00:00:00.000Z",
  ]);
  const snapshot = await getSignupSnapshot(source, "weekly", now);
  assert.equal(source.aggregates, 1);
  assert.equal(snapshot.startDate, "2026-12-20");
  assert.equal(snapshot.endDate, "2026-12-26");
  assert.deepEqual(snapshot.data.map(p => p.day), ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  const { todayDate, yesterdayDate, todayRegistration, yesterdayRegistration } = snapshot.registrations;
  assert.deepEqual([todayDate, yesterdayDate, todayRegistration, yesterdayRegistration], ["2026-12-21", "2026-12-20", 2, 2]);
  assert.equal(snapshot.data.find(p => p.key === todayDate).users, todayRegistration);
  assert.equal(snapshot.data.find(p => p.key === yesterdayDate).users, yesterdayRegistration);
  assert.ok(snapshot.data.slice(2).every(p => p.isFuture));
  const oldRoute = await getRegistrationTotals(source, now);
  assert.deepEqual([oldRoute.todayRegistration, oldRoute.yesterdayRegistration], [2, 2]);
  const revenueWeek = getRevenueRange("week", now);
  assert.equal(new Date(revenueWeek.start).toISOString().slice(0, 10), "2026-12-21");
});

test("Sunday starts a new week but the yesterday card still counts Saturday", async () => {
  const source = signupFixture(["2026-12-19T18:29:59.999Z"]);
  const snapshot = await getSignupSnapshot(source, "weekly", new Date("2026-12-19T18:30:00.000Z"));
  assert.equal(snapshot.registrations.yesterdayRegistration, 1);
  assert.equal(snapshot.registrations.yesterdayDate, "2026-12-19");
  assert.deepEqual(snapshot.data.map(p => [p.users, p.isFuture]), [[0,false],...Array.from({length:6}, () => [0,true])]);
});

test("Month and year chart reset at January 1 in IST, not UTC", async () => {
  const source = signupFixture(["2026-12-31T18:29:59.999Z", "2026-12-31T18:30:00.000Z"]);
  const now = new Date("2026-12-31T20:00:00.000Z");
  const monthly = await getSignupSnapshot(source, "monthly", now);
  const yearly = await getSignupSnapshot(source, "yearly", now);
  assert.equal(monthly.data.length, 12);
  assert.deepEqual(monthly.data.slice(0,2).map(p => [p.key,p.users,p.isFuture]), [["2027-01",1,false],["2027-02",0,true]]);
  assert.deepEqual(yearly.data.slice(-2).map(p => [p.key,p.users]), [["2026",1],["2027",1]]);
  assert.deepEqual(yearly.registrations, monthly.registrations);
  assert.equal(monthly.registrations.yesterdayRegistration, 1);
});
