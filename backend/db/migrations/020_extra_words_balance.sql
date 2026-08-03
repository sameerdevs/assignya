-- Purchased "extra words" balance — separate from the plan's monthly
-- word_limit because it does NOT reset every month; it's a standing credit
-- that only goes down as it's actually used (see workers/generationWorker.js,
-- which draws from this once a month's plan quota is exhausted). Self-serve
-- for now (see routes/account.js's POST /account/buy-words) — no real
-- payment processing exists yet; Stripe comes later.
ALTER TABLE users ADD COLUMN IF NOT EXISTS extra_words_balance INTEGER NOT NULL DEFAULT 0;
