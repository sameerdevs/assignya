ALTER TABLE generation_jobs
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS reference_sample TEXT;
