-- Tracks whether a job's exported file was run through the external
-- Assignya Humanizer API (see services/humanizerApi.js, routes/export.js)
-- rather than exported as-is, so the Review/Dashboard UI can reflect it.
ALTER TABLE generation_jobs ADD COLUMN IF NOT EXISTS humanized BOOLEAN NOT NULL DEFAULT false;
