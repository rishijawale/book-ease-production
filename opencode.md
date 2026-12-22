# OpenCode change log

This file records every change made to the BookEase project by OpenCode sessions.
It is the running change context/history; see `context.md` for the broader project
handoff snapshot.

## Conventions

- One entry per change, newest last.
- Each entry includes: date, title, what changed, why, files touched, verification,
  and follow-ups/notes.
- Keep secrets and environment values out of this file.

---

## 2026-12-22 — Create OpenCode change log

- **What changed:** Added `opencode.md` at the project root to track every change
  made to the project going forward.
- **Why:** User requested a running context of all changes OpenCode makes.
- **Files touched:** `opencode.md` (new).
- **Verification:** File created and reviewed.
- **Follow-ups / notes:** Untracked in Git at creation. Append a new entry for each
  subsequent change. `context.md` remains the high-level handoff snapshot.

## 2026-12-22 — Replace Lovable favicon with BookEase flower logo

- **What changed:** Replaced `public/favicon.ico` (previously the Lovable gradient
  heart) with a multi-size ICO (16/32/48) generated from the existing BookEase
  flower artwork in `public/bookease-meta-icon.png`. Added
  `public/favicon-16x16.png`, `public/favicon-32x32.png`, and
  `public/apple-touch-icon.png` (180x180). Updated `src/routes/__root.tsx` icon
  links to reference the PNG sizes and apple-touch icon.
- **Why:** User asked to remove the Lovable logo and reuse the existing BookEase
  branding (option A).
- **Files touched:** `public/favicon.ico`, `public/favicon-16x16.png` (new),
  `public/favicon-32x32.png` (new), `public/apple-touch-icon.png` (new),
  `src/routes/__root.tsx`.
- **Verification:** `npm test` — 29/29 pass; `npm run build` — pass. Generated icon
  images visually checked.
- **Follow-ups / notes:** In-app brand mark still uses the Lucide `Flower2` icon;
  not changed in this pass. Browsers may cache the old favicon until a hard
  refresh.

## 2026-12-22 - Cashfree subscriptions, 2-day free trial and Solo/Free plans

- **What changed:**
  - Added migration `supabase/migrations/20261222120000_subscriptions_billing.sql`
    with `plans`, `subscriptions`, `billing_orders`, `billing_events`, owner RLS,
    one-time 2-day trial on signup (no mandate) with backfill for existing users,
    entitlement resolution (`free` / `trial` / `solo`), free-plan enforcement
    (5 new bookings per IST calendar month, Solo-only advance tracking, WhatsApp
    and public booking page), and service-role RPCs for checkout records,
    activation, charges, failures, status sync, cancellation and deduplicated
    webhook handling. Seeded Solo Monthly (₹399 / 30 days) and Solo Yearly
    (₹3,999 / year) plans.
  - Added Supabase Edge Functions `billing` (user-authenticated `subscribe`,
    `sync`, `cancel`; Cashfree hosted subscription checkout; best-effort stale
    mandate cleanup; return URL `/billing/return`) and `billing-webhook`
    (HMAC SHA-256 signature verification with 10-minute timestamp window,
    deterministic event keys and idempotent DB processing). Configured both in
    `supabase/config.toml`. Added a `p_from_sync` flag to
    `billing_update_subscription_status` so status refreshes do not advance the
    webhook watermark.
  - Rebuilt `/pricing` as a real Free/Solo page with monthly/yearly toggle,
    trial messaging, auth-aware CTA and Cashfree checkout launch. Added
    `/billing/return` confirmation page.
  - Added `src/lib/billing.ts`, `src/hooks/use-entitlements.ts`,
    `PlanBanner` and `BillingSettingsCard` (Settings -> Billing with plan,
    trial, renewal, payment issue, refresh and cancel-at-period-end actions).
  - Gated Solo features in the app: public booking links and dashboard share
    controls, booking dialog free monthly cap and advance field, payment dialog
    and payments page CSV export / record payment, WhatsApp messages on
    bookings, WhatsApp reminders setting, and the public `/a/$slug` page now
    shows a paused state when the artist lacks Solo access.
  - Updated Supabase TypeScript types and added PGlite lifecycle tests in
    `tests/subscription-database.test.mjs`; included them in `npm test`.
- **Why:** User requested a real auto-renewing Cashfree subscription model
  (2-day free trial without a mandate, Solo monthly/yearly, limited Free plan
  after trial/lapse/cancel) and a redesigned pricing page.
- **Files touched:** `supabase/migrations/20261222120000_subscriptions_billing.sql`
  (new), `supabase/functions/billing/index.ts` (new),
  `supabase/functions/billing-webhook/index.ts` (new), `supabase/config.toml`,
  `tests/subscription-database.test.mjs` (new), `package.json`,
  `src/integrations/supabase/types.ts`, `src/lib/billing.ts` (new),
  `src/hooks/use-entitlements.ts` (new), `src/components/plan-banner.tsx` (new),
  `src/components/billing-settings-card.tsx` (new),
  `src/routes/pricing.tsx`, `src/routes/billing.return.tsx` (new),
  `src/routes/routeTree.gen.ts`, `src/routes/_authenticated/settings.tsx`,
  `src/routes/_authenticated/dashboard.tsx`,
  `src/routes/_authenticated/payments.tsx`,
  `src/routes/_authenticated/bookings.tsx`, `src/routes/a.$slug.tsx`,
  `src/components/app-shell.tsx`, `src/components/booking-dialog.tsx`,
  `src/components/payment-dialog.tsx`, `opencode.md`.
- **Verification:** `npm test` - 38/38 pass (including 9 subscription lifecycle
  tests); `npx tsc --noEmit` - pass; `npm run build` - pass and route tree
  regenerated. Live Cashfree checkout/webhook was not exercised because the
  migration, Edge Functions and Cashfree credentials must be configured in
  Supabase/Cashfree first.
- **Follow-ups / notes:**
  - Apply the migration and deploy `billing` and `billing-webhook` through the
    Supabase Dashboard or Supabase CLI; pushes to `main` only deploy the
    Cloudflare frontend.
  - Set Edge Function secrets (names only): `CASHFREE_CLIENT_ID`,
    `CASHFREE_CLIENT_SECRET`, `CASHFREE_ENV` (`sandbox` or `production`) and
    `CASHFREE_SUBSCRIPTION_WEBHOOK_SECRET` (the webhook also accepts
    `CASHFREE_WEBHOOK_SECRET` as a fallback). Use sandbox keys first and test
    UPI Autopay / card / eNACH mandate authorisation and the first debit.
  - Configure the Cashfree webhook URL
    `https://hmodfneztkgodqqkrkdh.supabase.co/functions/v1/billing-webhook`
    and whitelist the production/local domains as needed for hosted checkout.
  - The trial is one-time per account; existing accounts were backfilled with a
    2-day trial from migration time. If a user abandons checkout, their local
    subscription stays `pending` until retried, cancelled or expired.
  - `context.md` remains untracked local handoff context and was not committed.

## 2026-12-22 - Hide self-serve subscription cancellation from the UI

- **What changed:** Removed the **Cancel subscription** button and its confirmation
  handler from `BillingSettingsCard`, and removed cancellation prompts/copy from
  the billing card and `/pricing` (auto-renew text and the third pricing step now
  describe managing the plan in Settings and renewal via Cashfree). Solo
  subscription state still displays cancelled-at-period-end information when
  that state arrives from Cashfree webhooks or external cancellation.
  Backend support for the `billing` function `cancel` action, database
  cancellation RPCs and webhook handling was intentionally kept intact.
- **Why:** User asked to remove the cancel option from the app and chose the
  recommended UI-only removal so externally cancelled mandates still sync.
- **Files touched:** `src/components/billing-settings-card.tsx`,
  `src/routes/pricing.tsx`, `opencode.md`.
- **Verification:** `npx tsc --noEmit` pass; `npm test` pass; `npm run build`
  pass.
- **Follow-ups / notes:** Existing `billing` Edge Function still exposes the
  `cancel` action if an admin/support flow needs it; it is simply no longer
  called from the frontend.
