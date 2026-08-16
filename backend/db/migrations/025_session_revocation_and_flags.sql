-- Session revocation.
--
-- JWTs are stateless and live 7 days (see routes/auth.js's issueToken), so
-- before this there was no way to invalidate one: changing your password or
-- completing a password reset left every previously-issued token working
-- for the rest of its natural life. That's backwards — those are exactly
-- the two moments a user is trying to lock someone out.
--
-- Tokens now carry the token_version they were minted at, and middleware/
-- auth.js rejects any token whose version is behind the user's current one.
-- Bumping this column is therefore a "log out everywhere" switch.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- Replaces the hardcoded UUID constant that used to live in
-- routes/export.js (SPECIAL_ALLOW_DONE_HUMANIZE_USER_ID), which also
-- carried a real user's email address in a source comment. Per-account
-- exceptions belong in data, not in compiled-in application logic.
ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_rehumanize_done BOOLEAN NOT NULL DEFAULT false;

UPDATE users
SET allow_rehumanize_done = true
WHERE id = 'fd3aeed1-f179-4747-9d81-a3346112b582';
