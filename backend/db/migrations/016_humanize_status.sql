-- Lets a generation_jobs row sit in a transient "humanizing" state while the
-- external Assignya Humanizer API call is in flight (see workers/
-- humanizeWorker.js), the same way "running" works for the original
-- generation pipeline. Falls back to 'awaiting_review' when the humanize
-- pass finishes or fails, so the Review page's existing UI is what the
-- student always lands back on.
ALTER TABLE generation_jobs DROP CONSTRAINT IF EXISTS generation_jobs_status_check;
ALTER TABLE generation_jobs ADD CONSTRAINT generation_jobs_status_check
  CHECK (status IN ('queued', 'running', 'awaiting_review', 'humanizing', 'done', 'failed'));
