# Masti Adda — Backend Google Analytics & verified offer reporting

**Existing property (do not create a new one):** Firebase `masti-adda-f4bdb`; GA4 property `558279193`; web `G-6GY2TN93JV` (stream 16094932450); Android `com.mastiadda.app` (stream 16100027323; Firebase app ID `1:163739706839:android:b8020bc231fac0730f1792`). Web traffic was confirmed in the original property. Android SDK integration and website event work are owned by the respective frontend developer.

## Backend deployment

1. Set server-only environment variables in the VPS/PM2 backend service **not in frontend, Git, or client apps**:
   ```dotenv
   GA4_ENABLED=false
   GA4_WEB_MEASUREMENT_ID=G-6GY2TN93JV
   GA4_ANDROID_FIREBASE_APP_ID=1:163739706839:android:b8020bc231fac0730f1792
   GA4_WEB_API_SECRET=
   GA4_ANDROID_API_SECRET=
   ```
   Generate a distinct Measurement Protocol API secret in each corresponding GA4 data stream. Never expose them in logs, responses or browser/mobile code. Enable only after validating configuration and client consent; leave false in staging. Do not substitute production data or synthetic client identifiers.
2. Backend: `npm ci`, `node --test tests/*.test.js`. Ensure MongoDB collections/indexes for AnalyticsEvent and AnalyticsCheckout are created; the primary _id unique index enforces deduplication, TTL drops old records. Production PM2 `server.js` automatically starts an isolated worker every 30 seconds when enabled. If running only the serverless app.js adapter, schedule `node scripts/send-analytics-once.js` using an authorized private scheduler; it is not a public endpoint.
3. Deploy the backend first, then Admin frontend `npm ci && npm run build`. The new Admin Analytics page is under Dashboard → Analytics. It shows recorded paid INR payment totals, paid promo orders, confirmed voucher ledger, and GAP delivery status. HTTP accepted means transport receipt, **not** confirmed Google report processing. Actual financial values remain in DB. The dashboard links to the existing GA4 reports.
4. Validate using the [GA4 verification guide](https://developers.google.com/analytics/devguides/collection/protocol/ga4/verify-implementation) and non-production / DebugView events from an actual consented test client. Do not send fake production orders. Check that no events are sent when consent is denied or a stream secret is absent. A 2xx MP response alone is not proof of processing. No production deployment or external conversion was attempted in fixture tests.

## Frontend developer contract (optional and backward-compatible)

Send the optional `analytics` body object only when analytics consent is **true** and the user has a real Analytics identifier from the chosen tagged platform.

Web (real value from the existing Google tag `gtag('get', 'G-6GY2TN93JV', 'client_id', callback)`; optional actual numeric session_id):
```json
{
  "analytics": {
    "platform": "web",
    "consent": true,
    "clientId": "<real Google Analytics client_id>",
    "sessionId": 1234567890,
    "requestId": "<UUID for one promo quote submission>"
  }
}
```
Android (real Firebase SDK app instance ID; optional real session ID):
```json
{
  "analytics": {
    "platform": "android",
    "consent": true,
    "appInstanceId": "<real 32-hex Firebase analytics app_instance_id>",
    "sessionId": 1234567890,
    "requestId": "<UUID for one promo quote submission>"
  }
}
```
Examples are structural placeholders, not values to send. Omit `analytics` entirely if no consent / identifier. Never put auth token, email, phone, voucher/promo code, search text or analytics identifiers in URLs or logs. Persist the same promo quote UUID if retried, generate a new UUID for a new deliberate request. `requestId` is needed only for promo quotes; server purchase and voucher redemption use canonical IDs. The backend ignores invalid context rather than blocking normal checkout.

| Existing authenticated API | Existing body, plus optional analytics | Server event |
|---|---|---|
| POST /api/promo/apply | code, planId, analytics | promo_quote_success only after the valid quote; not a redemption |
| POST /api/payment/initiate or /create-order | planId, promoCode (optional), analytics | stores consented checkout context; purchase only after gateway verifies exact amount, matching subscription and canonical original order |
| POST /api/voucher/redeem | code, analytics | voucher_redeemed only for a newly committed zero-price subscription |

No response shape changed for consumer APIs. A repeated voucher response does NOT produce a new event. A paid order with promo uses `promo_used=1` on the standard `purchase` event, uses actual INR amount and an opaque canonical transaction hash. A voucher is never sent as purchase/revenue. Don't emit a second GA4 purchase from the frontend for these same transactions. Client-side screen views, play events, checkout attempts, engagement are separate. For app-to-web checkout use the web page's real tag ID and consent when initiating the web checkout. Do not copy raw token or GA ID into URL parameters; use a secure server-mediated exchange.

The background worker claims one event atomically. An ambiguous send (timeout/process interruption/non-2xx) is marked Needs review and is not automatically resent, to prevent duplicates. The 48-hour attribution window is enforced; events and temporary context expire. Personal identifiers are removed after dispatch. The worker validates real gateway enquiry for classic callback completions, without creating another payment or subscription. If the GA4 API is down, business operations continue. Some measurements may be missed due to missing consent/context or process/DB failure; no fabricated observations.

## Promo/voucher data accuracy

Admin returns `confirmedClaims`, `remainingUses`, `usageNeedsReview`, `reservedCount` for promos. Newly created code explicitly persists zero counters and empty ledgers. Promo claim is independently derived from a success positive INR payment and matching paid subscription dated after code creation; pending checkout holds do not count as claims. Voucher claim requires usedBy and matching zero-price subscription. If legacy flags/counters disagree with evidence, the row displays Needs review and doesn't invent available quota. Overview totals explicitly say all codes/vouchers, separate from the individual row. No demo fallback is returned, and failure is displayed as failure (not zero).

**Do not mass-delete or reset production redemptions/codes.** A mismatch indicates historical data requires audit against gateway records. Verify which records are test-only and which real before cleanup. Admin mutation remains subject to existing ledger guard. New creates cannot accept user-supplied claimed counters.

## QA

Automated tests exercise strict amounts and consent, malformed IDs, duplicate checkout callbacks/quotes/vouchers, Google transport uncertainty, admin authorization, real-count aggregation and stale counters, existing voucher rollback and concurrency, and all prior repository tests. Local fixture tests and admin build are not live gateway transactions or live GA4 delivery verification.
