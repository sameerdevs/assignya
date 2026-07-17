ALTER TABLE generation_jobs
  ADD COLUMN IF NOT EXISTS formatting_spec JSONB;
