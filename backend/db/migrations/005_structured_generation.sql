ALTER TABLE generation_jobs
  ADD COLUMN IF NOT EXISTS known_sources TEXT,
  ADD COLUMN IF NOT EXISTS generation_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
