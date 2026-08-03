-- Plans aren't live yet (packages/pricing/Stripe land later) — no user
-- should silently look like they have a "Standard" 50K plan they never
-- got. word_limit now defaults to NULL ("no plan assigned") and every
-- existing row is reset to match, since nobody has actually purchased
-- anything yet.
ALTER TABLE users ALTER COLUMN word_limit DROP NOT NULL;
ALTER TABLE users ALTER COLUMN word_limit DROP DEFAULT;
UPDATE users SET word_limit = NULL;
