-- Stripe billing plumbing. `plan`/`word_limit` (019_plan_tiers.sql) stay the
-- source of truth for feature gates — these columns only track the Stripe
-- side of things so the webhook handler (routes/stripeWebhook.js) knows
-- which customer/subscription an account maps to and whether payment is
-- currently healthy (subscription_status mirrors Stripe's own status
-- strings — active/past_due/canceled/incomplete/trialing — rather than
-- inventing a separate enum, so the webhook handler can just write it
-- through unchanged).
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status TEXT;

-- Stripe retries webhook delivery on anything but a 2xx, and can also
-- redeliver the same event id more than once in the ordinary course of
-- things — this table lets the webhook handler check "have I already
-- applied this event id" before touching plan/word_limit/balance, so a
-- retry can't double-apply a word purchase or double-process a renewal.
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
