# Masti Adda GA4 full product coverage (Android + website)

## Who owns what

Backend sends verified purchase, promo_quote_success, voucher_redeemed and the allowlisted successful API actions in backend/services/analyticsActions.js. These are distinct from UI events. No fake engagement durations, no raw search query, no auth/payment/voucher/OTP details. API actions do not mean the page was visible or video actually played.

For explicit user initiated API calls, add an optional header X-Analytics-Context with a JSON object (not in URL). Use the real current SDK identifier, consent true and stable UUID per logical request; same UUID on retry, new UUID for genuinely separate action. Attach only to user actions on the allowlisted routes; NOT automatic polling, autoplay prefetch, background progress sync or admin requests. Keep existing body.analytics on promo/apply, payment/initiate and voucher/redeem unchanged. No tracking without analytics consent. Do not log header values. No GA secrets in the client.

Web: {"platform":"web","consent":true,"clientId":"<SDK client_id>","sessionId":1234567890,"requestId":"<UUID>"}
Android: {"platform":"android","consent":true,"appInstanceId":"<SDK app_instance_id>","sessionId":1234567890,"requestId":"<UUID>"}
Sample IDs/session numbers are placeholders; retrieve real values. Omit sessionId if unavailable. Website and Android are the verified configured streams; iOS needs its own Firebase stream and implementation if shipped.

## Frontend events (direct GA4 SDK, no backend endpoint)

| Area | Event names and when to fire |
|---|---|
| App/web entry & navigation | SDK automatic first_open, session_start, user_engagement; screen_view on actual screen navigation / page_view on actual web route change (not twice) |
| Onboarding/auth | onboarding_start, onboarding_complete, login on authenticated session, sign_up only genuinely new account, logout, profile_complete |
| Discovery | view_item_list for visible content list, select_item on real selection, view_item for shown content detail, banner_click, category_select, search (no raw search term), search_results_view, filter_apply |
| Video | video_start once actual playback begins, video_pause, video_resume, video_progress at 25/50/75% once each per playback session, video_complete at actual end, video_error with allowlisted error category, buffering_start/end measured from player |
| Content formats | content_type movie/series/episode/microdrama/reel/audio; stable public content_id; audio_start, audio_pause, audio_resume, audio_progress, audio_complete, audio_error; reel_view/complete on actual visibility/playback, not preload |
| Lists/social | watchlist_add/remove, bookmark_add/remove, like/dislike, follow/unfollow, comment_submit, rating_submit, share on actual interaction (no private comment text or recipient) |
| Subscription | view_plans, select_plan, begin_checkout, promo_apply_attempt/result with allowlisted outcome (no raw code), voucher_redeem_attempt, checkout_cancelled/payment_error only on real outcome |
| Notifications & help | notification_open, notification_permission_result, support_open, support_submit, settings_view, preference_update, outbound_click only safe destination category |
| Engagement | SDK active time and retention; actual playback watch duration from player, no artificial engagement_time_msec, no background ticks |
| Reliability | app_error or player_error with allowlisted category; use Crashlytics for crash detail, never GA raw stack/URLs |

Backend exclusively emits purchase, promo_quote_success, voucher_redeemed. Do not emit these from clients.

Allowed UI parameters: public content_id, content_type, category_id, plan_id, platform, screen_name (fixed enumeration), progress_percent, duration_seconds measured, result (fixed enum), error_type (fixed enum). No account identifiers, email, name, phone, OTP, raw query, comment, token, URLs with query strings or raw payment references. Configure event-scoped custom dimensions when reporting custom parameters is required. Verify automatic page URLs exclude sensitive query params and avoid collecting raw search text.

## QA
- Latest frontend build(s), enable analytics consent, use Firebase DebugView for Android and Tag Assistant on website. Confirm events and params match user actions.
- Cancelled/failed and pending payment: no purchase event. Verified paid order emits once; voucher zero-value redemption emits once.
- No consent, malformed context, repeated same request UUID, failed API responses and prefetch: no new server action event.
- Local unit tests use mock storage and transport. No production database changes, no fake GA live events. Server delivery requires GA4_ENABLED=true plus stream API secrets; frontend SDK verification is separate. Admin > Analytics shows actual server delivery status and business totals, not invented full GA reports.
- Consider a separately scheduled GA4 Data API integration for embedded traffic/retention reporting; Google Analytics dashboard currently provides those reports.

## Backend terminal logs
Run the backend with its normal npm run dev / npm start command. With GA4 enabled, the terminal displays stream readiness, QUEUED on the first successful event insert, and HTTP ACCEPTED or DELIVERY UNCERTAIN when the Measurement Protocol worker attempts delivery (up to 30 seconds for its next poll). HTTP ACCEPTED is transport acknowledgement only; verify actual ingestion in GA4. Set GA4_LOG_EVENTS=false to silence event logs. No client IDs, credentials, URLs, event payloads, or personal details are logged. Frontend SDK events sent directly to Google are not visible in backend terminal.

API terminal tracing: all /api requests now show method, declared route template, HTTP status, elapsed milliseconds, analytics context validity/source, and eligibility. GA4 HTTP delivery logs display allowlisted parameter names, not values. Set API_TRACE_LOGS=false to disable request traces.
