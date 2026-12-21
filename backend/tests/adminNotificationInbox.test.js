const test = require("node:test");
const assert = require("node:assert/strict");
const { getAdminInbox, adminNotificationDto } = require("../services/adminNotificationInbox.service");

test("Bell preview is capped separately from actual unread and all totals", async () => {
  let calls = 0;
  const all = Array.from({length: 51}, (_, i) => ({_id: i, isRead: true, adminReadAt: i < 9 ? new Date() : null}));
  const db = {aggregate: async (pipeline) => {
    calls += 1;
    assert.deepEqual(pipeline[0].$sort, {createdAt: -1, _id: -1});
    assert.ok(!pipeline[1].$project.targetUser);
    const facet = pipeline[2].$facet;
    assert.deepEqual(facet.unread[0].$match, {adminReadAt: null});
    const unread = all.filter(n => n.adminReadAt == null);
    return [{
      recent: all.slice(0, facet.recent[0].$limit),
      unread: unread.slice(0, facet.unread[1].$limit),
      total: [{count: all.length}], unreadTotal: [{count: unread.length}],
    }];
  }};
  const result = await getAdminInbox(db);
  assert.equal(calls, 1);
  assert.deepEqual([result.totalCount, result.unreadCount, result.recent.length, result.unread.length], [51, 42, 8, 8]);
  assert.ok(result.recent.every(n => n.isRead));
  assert.ok(result.unread.every(n => !n.isRead));
  assert.equal(result.unread[0]._id, 9);
});

test("Admin status does not depend on or overwrite the app user's read receipt", () => {
  const userReadAt = new Date("2026-12-21T09:00:00Z");
  const raw = {_id:"notice", isRead:true, readAt:userReadAt, adminReadAt:null};
  assert.deepEqual(adminNotificationDto(raw), {_id:"notice", isRead:false, readAt:null});
  assert.equal(raw.isRead, true);
  assert.equal(raw.readAt, userReadAt);
  const adminRead = new Date();
  assert.deepEqual(adminNotificationDto({_id:"notice",isRead:false,adminReadAt:adminRead}),
    {_id:"notice",isRead:true,readAt:adminRead});
});

test("An empty inbox reports zeros rather than demo records", async () => {
  assert.deepEqual(await getAdminInbox({aggregate: async () => []}),
    {recent:[],unread:[],totalCount:0,unreadCount:0});
});
