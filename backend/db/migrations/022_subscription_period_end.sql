-- Current billing period end for the dashboard's "Renews in X days" badge —
-- set from Stripe's subscription.current_period_end whenever a subscription
-- is created/renewed/changed (see services/stripe.js), cleared on cancel.
ALTER TABLE users ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
