-- Per-user monthly word allowance, tied to the 20K/50K/200K packages.
-- No billing system exists yet, so this is just a plain quota column —
-- defaults everyone to the 50K "Standard" tier until billing picks a plan.
ALTER TABLE users ADD COLUMN IF NOT EXISTS word_limit INTEGER NOT NULL DEFAULT 50000;
