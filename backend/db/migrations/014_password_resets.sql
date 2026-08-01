-- Password-reset flow: a hashed, single-use token with an expiry, stored
-- directly on the user row (simpler than a separate table since a user can
-- only have one outstanding reset request at a time — a new request just
-- overwrites the old token).
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMPTZ;
