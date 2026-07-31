-- Marketing-email opt-in. Deliberately no default-true anywhere in the app
-- (see auth.js/newsletter.js) — a pre-checked consent box is not valid
-- consent under GDPR Recital 32, and this product already targets EU
-- compliance (see the AI Act disclosure metadata elsewhere in this schema).
ALTER TABLE users ADD COLUMN IF NOT EXISTS newsletter_opt_in BOOLEAN NOT NULL DEFAULT false;

-- Landing-page visitors who subscribe without ever creating an account.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
