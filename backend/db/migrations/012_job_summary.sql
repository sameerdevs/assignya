-- One-sentence summary of the generated draft, shown on the dashboard list
-- and Review page so a project's content is recognizable without opening
-- it. Nullable: older jobs (generated before this shipped) simply have none.
ALTER TABLE generation_jobs ADD COLUMN IF NOT EXISTS summary TEXT;
