-- Real per-call token usage from the LLM provider, so pricing/word-cap
-- decisions can be based on actual usage instead of estimates. job_id is
-- nullable because some calls (style extraction at signup, outline options
-- before a job exists) happen outside a generation_jobs row.
CREATE TABLE IF NOT EXISTS token_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES generation_jobs(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_token_logs_action ON token_logs(action);
CREATE INDEX IF NOT EXISTS idx_token_logs_job_id ON token_logs(job_id);
