ALTER TABLE generation_jobs
  ADD COLUMN IF NOT EXISTS subject TEXT;
