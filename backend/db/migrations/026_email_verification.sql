-- Email verification at signup.
--
-- Before this, signup accepted any syntactically-plausible string as an
-- email (routes/auth.js only checked the address wasn't already taken), so
-- one person could mint unlimited accounts and claim the free plan's word
-- allowance on each. Verification doesn't make that impossible — disposable
-- inbox services exist — but it removes the zero-effort version of it and
-- means the user list is made of reachable addresses.
--
-- Token storage mirrors the password-reset columns from 014: the raw token
-- goes out in the emailed link, only its sha256 hash is stored, so a leaked
-- database backup can't be used to verify anyone's account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token_expires TIMESTAMPTZ;

-- Grandfather every account that already exists, INCLUDING paying
-- subscribers. Generation is gated on email_verified_at being non-null
-- (middleware/auth.js), so without this backfill deploying the feature
-- would instantly lock every current user — Starter/Pro/Max included — out
-- of the product they're paying for, with no way back in but a support
-- email. New signups after this migration start unverified as intended.
UPDATE users SET email_verified_at = now() WHERE email_verified_at IS NULL;
