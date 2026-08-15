-- Append-only usage ledger.
--
-- Replaces the old accounting model, which derived "words used this month"
-- by summing draft_content across the user's current-month generation_jobs
-- rows (see services/wordUsage.js before this migration). That had three
-- holes, all of them free money for anyone who noticed:
--
--   1. Deleting a project deleted its words from the total, so
--      generate -> copy the draft -> DELETE /api/jobs/:id reset the monthly
--      quota to zero, repeatable indefinitely.
--   2. Only the *surviving* draft counted. Regenerating a job 100 times cost
--      100 full-draft LLM calls and was billed once.
--   3. Work that never produces a job row (outline options) or that rewrites
--      an existing one in place (section rewrite, humanize) was billed zero.
--
-- The fix is to record consumption at the moment it happens, in a table
-- nothing else cascades into. job_id is deliberately ON DELETE SET NULL
-- rather than CASCADE: deleting a project must orphan the charge, never
-- erase it.
CREATE TABLE IF NOT EXISTS usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES generation_jobs(id) ON DELETE SET NULL,
  -- Which billable operation this was: draft, regenerate, outline_options,
  -- section_rewrite, humanize.
  action TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0 CHECK (words >= 0),
  -- 'reserved' rows are written up front, before the expensive call, while
  -- the user row is locked — that's what makes the quota check atomic
  -- against concurrent requests. They're updated to 'committed' with the
  -- real word count once the work finishes, or deleted if it failed.
  -- Both states count against quota; a reservation that leaks (process
  -- killed mid-job) fails closed, which is the correct direction.
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('reserved', 'committed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_events_user_created
  ON usage_events (user_id, created_at);

-- Backfill from existing drafts so nobody's month silently resets to zero
-- on the deploy that ships this. Guarded on emptiness so re-running the
-- migration (or running it against a DB that already has live ledger rows)
-- can't double-count.
INSERT INTO usage_events (user_id, job_id, action, words, status, created_at)
SELECT
  j.user_id,
  j.id,
  'draft',
  coalesce(array_length(regexp_split_to_array(trim(j.draft_content), '\s+'), 1), 0),
  'committed',
  j.created_at
FROM generation_jobs j
WHERE j.draft_content IS NOT NULL
  AND trim(j.draft_content) <> ''
  AND NOT EXISTS (SELECT 1 FROM usage_events);
