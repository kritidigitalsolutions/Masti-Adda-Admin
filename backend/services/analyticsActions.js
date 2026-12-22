// Only fixed, low-cardinality event names. Never forward paths, search text,
// tokens, user details, comments, payment IDs, or request/response bodies.
// API success is not proof that a screen was seen or media was played.
const definitions = [
  ["GET", "/(?:content|audio-stories|episodes|microdramas|microdramas-episodes)/search", "api_search_results"],
  ["GET", "/(?:content(?:/landing)?|movies|series|episodes|microdramas|audio-stories(?:/home)?|ai-reels|webpage-layout(?:/banners|/sections)?|home-banners|intro-screens)", "api_discovery_loaded"],
  ["GET", "/(?:content|movies|series|episodes|microdramas|microdramas-episodes|audio-stories|ai-reels)/[a-f0-9]{24}", "api_content_detail_loaded"],
  ["GET", "/(?:movies|series)/slug/[^/]+", "api_content_detail_loaded"],
  ["GET", "/series/episodes/[a-f0-9]{24}", "api_episodes_loaded"],
  ["GET", "/(?:categories|audio-categories)(?:/[^/]+)?", "api_categories_loaded"],
  ["GET", "/audio-episodes/[a-f0-9]{24}/play", "api_audio_access_granted"],
  ["POST", "/auth/send-otp", "api_otp_requested"],
  ["POST", "/auth/verify-otp", "api_otp_verified"],
  ["POST", "/auth/(?:google-login|website-login)", "api_auth_completed"],
  ["POST", "/auth/(?:logout|log-out)", "api_logout_completed"],
  ["POST", "/user/complete-profile", "api_profile_completed"],
  ["PATCH", "/user/update-profile", "api_profile_updated"],
  ["PUT", "/preferences", "api_preferences_updated"],
  ["GET", "/(?:plan|plans)(?:/[^/]+)?", "api_plans_loaded"],
  ["POST", "/payment/(?:initiate|create-order)", "api_checkout_created"],
  ["POST", "/subscription/subscribe", "api_free_subscription_request"],
  ["DELETE", "/subscription/cancel", "api_subscription_cancelled"],
  ["POST", "/watchlist", "api_watchlist_added"],
  ["DELETE", "/watchlist/[a-f0-9]{24}", "api_watchlist_removed"],
  ["GET", "/watchlist", "api_watchlist_loaded"],
  ["GET", "/(?:continue-watching|watch-progress)", "api_continue_watching_loaded"],
  ["PATCH", "/(?:watch-progress|continue-watching)/complete/[a-f0-9]{24}", "api_video_completion_saved"],
  ["DELETE", "/(?:watch-progress|continue-watching)/[a-f0-9]{24}", "api_watch_history_removed"],
  ["GET", "/audio-progress/continue", "api_continue_listening_loaded"],
  ["POST", "/audio-progress/[a-f0-9]{24}/complete", "api_audio_completion_saved"],
  ["POST", "/ai-reels/[a-f0-9]{24}/view", "api_reel_view_saved"],
  ["POST", "/ai-reels/[a-f0-9]{24}/complete", "api_reel_completion_saved"],
  ["POST", "/ai-reels/[a-f0-9]{24}/share", "api_reel_share_saved"],
  ["POST", "/ai-reels/replay", "api_reel_replay_updated"],
  ["POST", "/interaction/toggle/like/(?:[^/]+/)?[a-f0-9]{24}", "api_like_toggled"],
  ["POST", "/interaction/toggle/dislike/(?:[^/]+/)?[a-f0-9]{24}", "api_dislike_toggled"],
  ["POST", "/interaction/toggle/bookmark/(?:[^/]+/)?[a-f0-9]{24}", "api_bookmark_toggled"],
  ["POST", "/interaction/toggle/follow/[a-f0-9]{24}", "api_follow_toggled"],
  ["POST", "/(?:v1/app/)?comments(?:/[a-f0-9]{24})?", "api_comment_added"],
  ["PUT", "/(?:v1/app/)?comments/[a-f0-9]{24}", "api_comment_updated"],
  ["PATCH", "/(?:v1/app/)?comments/[a-f0-9]{24}", "api_comment_updated"],
  ["DELETE", "/(?:v1/app/)?comments/[a-f0-9]{24}", "api_comment_deleted"],
  ["POST", "/rating/rate", "api_rating_saved"],
  ["GET", "/notifications", "api_notifications_loaded"],
  ["PATCH", "/notifications/(?:read-all|[a-f0-9]{24}/read)", "api_notifications_read"],
  ["PATCH", "/notification-settings", "api_notification_settings_updated"],
  ["GET", "/help(?:/[^/]+)?", "api_help_loaded"],
  ["POST", "/support", "api_support_ticket_created"],
  ["POST", "/support/reply/[a-f0-9]{24}", "api_support_reply_saved"],
];
const routes = definitions.map(([method, pattern, name]) => ({ method, name, path: new RegExp("^/api" + pattern + "/?$", "i") }));
const actionNames = [...new Set(routes.map(route => route.name))];
function matchAction(method, path) {
  if (typeof path !== "string") return null;
  return routes.find(route => route.method === method && route.path.test(path))?.name || null;
}
module.exports = { actionNames, matchAction };
