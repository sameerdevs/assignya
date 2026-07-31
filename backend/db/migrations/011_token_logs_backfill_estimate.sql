-- Real per-call token usage only exists from the moment token_logs logging
-- shipped (see 010_token_logs.sql) — nothing upstream (OpenAI/Gemini) lets
-- us recover exact counts for jobs generated before that. This backfills a
-- single rough ESTIMATED row per pre-existing job so the usage dashboard
-- isn't empty for everything already created, using the ~4-chars-per-token
-- rule of thumb against the stored task brief + guidelines (input) and
-- draft content (output). is_estimated distinguishes these from real
-- measured rows everywhere they're read (see routes/admin.js) so estimated
-- and measured numbers are never silently blended.
--
-- Idempotent like every migration here (see README: migrations re-run on
-- every deploy) via the NOT EXISTS guard — a job only ever gets backfilled
-- once, and never after it has a real logged row.
ALTER TABLE token_logs ADD COLUMN IF NOT EXISTS is_estimated BOOLEAN NOT NULL DEFAULT false;

INSERT INTO token_logs (job_id, action, provider, model, input_tokens, output_tokens, total_tokens, is_estimated)
SELECT
  gj.id,
  'legacy_job_estimate',
  'unknown',
  'pre-tracking estimate',
  GREATEST(ROUND(LENGTH(COALESCE(gj.task_brief, '') || COALESCE(gj.formatting_guidelines, '')) / 4.0), 0)::int,
  GREATEST(ROUND(LENGTH(COALESCE(gj.draft_content, '')) / 4.0), 0)::int,
  GREATEST(ROUND(LENGTH(COALESCE(gj.task_brief, '') || COALESCE(gj.formatting_guidelines, '') || COALESCE(gj.draft_content, '')) / 4.0), 0)::int,
  true
FROM generation_jobs gj
WHERE gj.draft_content IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM token_logs tl WHERE tl.job_id = gj.id);
