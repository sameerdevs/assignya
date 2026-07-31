import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { env } from "../config/env.js";

export const adminRouter = Router();
adminRouter.use(requireAuth);

// Cost/usage data, not something every signed-in student should see —
// gated by an explicit email allowlist (ADMIN_EMAILS) on top of normal
// login, separate from and in addition to requireAuth above.
async function requireAdmin(req, res, next) {
  try {
    if (env.adminEmails.length === 0) {
      return res.status(403).json({ error: "Admin access is not configured." });
    }
    const result = await pool.query("SELECT email FROM users WHERE id = $1", [req.userId]);
    const email = result.rows[0]?.email?.toLowerCase();
    if (!email || !env.adminEmails.includes(email)) {
      return res.status(403).json({ error: "Not authorized." });
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Estimated rows (backfilled once for jobs generated before real logging
// shipped — see migration 011) are kept split out everywhere, never blended
// into "real" totals — an estimate silently averaged into measured numbers
// would misrepresent the actual bill this dashboard exists to track.
adminRouter.get("/token-usage", requireAdmin, async (req, res, next) => {
  try {
    const byAction = await pool.query(`
      SELECT
        action,
        provider,
        model,
        is_estimated,
        COUNT(*) AS calls,
        AVG(input_tokens)::numeric(12,1) AS avg_input,
        AVG(output_tokens)::numeric(12,1) AS avg_output,
        AVG(total_tokens)::numeric(12,1) AS avg_total,
        SUM(input_tokens) AS sum_input,
        SUM(output_tokens) AS sum_output,
        SUM(total_tokens) AS sum_total
      FROM token_logs
      GROUP BY action, provider, model, is_estimated
      ORDER BY is_estimated ASC, sum_total DESC
    `);

    const totals = await pool.query(`
      SELECT
        is_estimated,
        COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS sum_input,
        COALESCE(SUM(output_tokens), 0) AS sum_output,
        COALESCE(SUM(total_tokens), 0) AS sum_total,
        COUNT(DISTINCT job_id) AS distinct_jobs
      FROM token_logs
      GROUP BY is_estimated
    `);
    const measuredTotals = totals.rows.find((r) => !r.is_estimated) || {
      calls: 0, sum_input: 0, sum_output: 0, sum_total: 0, distinct_jobs: 0,
    };
    const estimatedTotals = totals.rows.find((r) => r.is_estimated) || {
      calls: 0, sum_input: 0, sum_output: 0, sum_total: 0, distinct_jobs: 0,
    };

    const perJob = await pool.query(`
      SELECT job_id, SUM(total_tokens) AS total
      FROM token_logs
      WHERE job_id IS NOT NULL AND NOT is_estimated
      GROUP BY job_id
    `);
    const jobTotals = perJob.rows.map((r) => Number(r.total));
    const avgPerJob = jobTotals.length ? jobTotals.reduce((a, b) => a + b, 0) / jobTotals.length : 0;

    const recent = await pool.query(`
      SELECT action, provider, model, input_tokens, output_tokens, total_tokens, job_id, is_estimated, created_at
      FROM token_logs
      ORDER BY created_at DESC
      LIMIT 25
    `);

    res.json({
      byAction: byAction.rows,
      measuredTotals,
      estimatedTotals,
      avgTokensPerJob: Math.round(avgPerJob),
      recent: recent.rows,
    });
  } catch (err) {
    next(err);
  }
});
