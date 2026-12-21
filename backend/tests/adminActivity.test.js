const test = require("node:test");
const assert = require("node:assert/strict");
const Activity = require("../models/adminActivity.model");
const Notification = require("../models/notification.model");
const { makeActivity, recordAdminActivity } = require("../services/adminActivity.service");
const { getAdminInbox } = require("../services/adminNotificationInbox.service");

const userId = "507f1f77bcf86cd799439011";
const requestId = "507f1f77bcf86cd799439012";
const now = new Date("2026-12-21T10:00:00Z");
test("Activity distinguishes real signup, sign-in, and deletion lifecycle events", () => {
  const signup = makeActivity("signup", userId, "phone", now);
  const login = makeActivity("login", userId, "google", now);
  assert.equal(signup.title, "New user registered");
  assert.equal(login.title, "User logged in");
  assert.match(login.message, /Google/);
  for (const [type, verb] of [["deletionRequested","requested"],["deletionApproved","approved"],["deletionRejected","rejected"]]) {
    assert.equal(makeActivity(type, requestId, null, now).title, "Account deletion " + verb);
  }
  assert.equal(makeActivity("promo", userId, null, now), null);
  assert.equal(makeActivity("signup", "personal@example.test", null, now), null);
  assert.doesNotMatch(signup.message, new RegExp(userId));
});
test("Retries do not duplicate signups or the same login window", () => {
  const later = new Date(+now + 60_000), next = new Date(+now + 300_000);
  assert.equal(makeActivity("signup",userId,"phone",now)._id,makeActivity("signup",userId,"google",next)._id);
  assert.equal(makeActivity("login",userId,"phone",now)._id,makeActivity("login",userId,"phone",later)._id);
  assert.notEqual(makeActivity("login",userId,"phone",now)._id,makeActivity("login",userId,"phone",next)._id);
  assert.notEqual(makeActivity("login",userId,"phone",now)._id,makeActivity("login",userId,"web",now)._id);
});
test("Writes use the admin collection only and are idempotent", async (t) => {
  const memory = new Map();
  const update = t.mock.method(Activity, "updateOne", async (filter, patch, options) => {
    assert.equal(options.upsert, true);
    assert.equal(filter._id,patch.$setOnInsert._id);
    if (!memory.has(filter._id)) memory.set(filter._id,patch.$setOnInsert);
  });
  const broadcast = t.mock.method(Notification, "updateOne", async () => { throw Error("wrong collection"); });
  await recordAdminActivity("signup", userId, "phone");
  await recordAdminActivity("signup", userId, "phone");
  await recordAdminActivity("deletionRequested", requestId);
  const rows = [...memory.values()];
  assert.equal(update.mock.callCount(), 3);
  assert.equal(broadcast.mock.callCount(), 0);
  assert.notEqual(Activity.collection.name, Notification.collection.name);
  const inbox = await getAdminInbox({ aggregate: async () => [{ recent: rows, unread: rows, total: [{count:2}], unreadTotal: [{count:2}] }] });
  assert.deepEqual(inbox.recent.map(n=>n.type),["SIGNUP","ACCOUNT"]);
  assert.equal(inbox.unreadCount,2);
});
