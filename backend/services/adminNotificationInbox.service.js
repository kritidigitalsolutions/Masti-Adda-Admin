const PREVIEW_LIMIT = 8;

function adminNotificationDto(record) {
  const { adminReadAt, ...fields } = record;
  return { ...fields, isRead: Boolean(adminReadAt), readAt: adminReadAt ?? null };
}

async function getAdminInbox(Notification) {
  const [inbox] = await Notification.aggregate([
    { $sort: { createdAt: -1, _id: -1 } },
    { $project: { title: 1, message: 1, type: 1, category: 1, createdAt: 1, sentAt: 1, adminReadAt: 1 } },
    { $facet: {
      recent: [{ $limit: PREVIEW_LIMIT }],
      unread: [{ $match: { adminReadAt: null } }, { $limit: PREVIEW_LIMIT }],
      total: [{ $count: "count" }],
      unreadTotal: [{ $match: { adminReadAt: null } }, { $count: "count" }],
    } },
  ]);
  return {
    recent: (inbox?.recent ?? []).map(adminNotificationDto),
    unread: (inbox?.unread ?? []).map(adminNotificationDto),
    totalCount: inbox?.total?.[0]?.count ?? 0,
    unreadCount: inbox?.unreadTotal?.[0]?.count ?? 0,
  };
}

module.exports = { getAdminInbox, adminNotificationDto };
