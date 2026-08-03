-- Real 4-tier pricing (Free/Starter/Pro/Max) — see config/plans.js. Every
-- account gets an explicit plan slug now instead of "no plan" being implied
-- by a NULL word_limit (018_no_default_plan.sql). New signups default to
-- 'free'; existing users (all NULL word_limit per 018) are backfilled to
-- 'free' too, since nobody has actually purchased a paid tier yet.
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_plan_check;
ALTER TABLE users ADD CONSTRAINT users_plan_check CHECK (plan IN ('free', 'starter', 'pro', 'max'));

-- word_limit is kept in sync with `plan` (see routes/account.js) rather than
-- replaced outright — wordUsage.js's monthly-usage query already joins on
-- it directly and there's no reason to touch that query's shape here.
UPDATE users SET word_limit = 1000, plan = 'free' WHERE word_limit IS NULL;
