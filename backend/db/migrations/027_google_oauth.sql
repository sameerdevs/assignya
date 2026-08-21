-- "Sign in with Google" on the signup/login pages.
--
-- password_hash has been NOT NULL since 001_init, which makes a Google-only
-- account impossible to insert: there is no password to hash and inventing a
-- random one would just be an unreachable credential taking up a column.
-- Dropping the constraint is what lets an account authenticate by provider
-- instead. Every read of the column already has to cope with "this user has
-- no password" as a result — see routes/account.js's password-change and
-- delete-account handlers.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Google's stable subject claim, not the email. Google explicitly documents
-- `sub` as the only identifier guaranteed never to change for an account,
-- whereas an email address on a Workspace domain can be renamed. Matching on
-- sub means a rename doesn't silently strand someone with a second account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;

-- Partial index because the overwhelming majority of rows are password
-- accounts with a NULL here, and there's no reason to index those.
CREATE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
