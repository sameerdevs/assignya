-- Referral program. A paid-plan user gets a referral_code; a friend who
-- signs up with it and buys any paid plan within 30 days converts the
-- referral, crediting both sides 30% off their own second billing month
-- (see services/referrals.js, routes/stripeWebhook.js's invoice.created/
-- invoice.paid handling).
--
-- paid_invoice_count is the anti-farming guard: it's a lifetime counter,
-- incremented once per confirmed subscription invoice and NEVER reset by
-- cancellation/revertUserToFree, so a cancel-then-resubscribe cycle can't
-- re-open a fresh "second month" to farm the discount again.
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_invoice_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_discount_balance_pct INTEGER NOT NULL DEFAULT 0;

-- One row per referred signup. referee_user_id is UNIQUE — an account can
-- only ever have been referred once, by whoever's code it signed up with.
CREATE TABLE IF NOT EXISTS referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | converted | expired
  signup_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  conversion_deadline TIMESTAMPTZ NOT NULL,
  converted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals(referrer_user_id);
CREATE INDEX IF NOT EXISTS referrals_status_deadline_idx ON referrals(status, conversion_deadline);

-- Per-invoice ledger for the dynamically-created discount coupon. Makes
-- consumption of referral_discount_balance_pct idempotent (a redelivered
-- invoice.paid webhook won't double-decrement) and reversible (a failed
-- payment marks the row 'reversed' instead of ever having spent the balance).
CREATE TABLE IF NOT EXISTS referral_invoice_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT NOT NULL UNIQUE,
  coupon_id TEXT NOT NULL,
  pct_applied INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied', -- applied | confirmed | reversed
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
