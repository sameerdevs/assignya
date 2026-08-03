import { pool } from "../db/pool.js";
import { PLANS } from "../config/plans.js";

// Runs once a month (see workers/billingWorker.js's repeatable job) for
// every Max-plan account — the only tier with wordRollover enabled (see
// config/plans.js). Whatever portion of *last* month's plan quota went
// unused gets added to extra_words_balance, so it doesn't just vanish at
// the reset — but capped at exactly one month's worth of the plan (the
// same wordLimit), so a balance can never silently grow unbounded across
// several quiet months in a row.
export async function applyMonthlyRollover() {
  const maxPlan = PLANS.max;
  const usersResult = await pool.query(
    "SELECT id, word_limit, extra_words_balance FROM users WHERE plan = 'max'"
  );

  let updated = 0;
  for (const user of usersResult.rows) {
    const cap = user.word_limit ?? maxPlan.wordLimit;

    const usageResult = await pool.query(
      `SELECT coalesce(sum(
         CASE WHEN draft_content IS NOT NULL
           THEN array_length(regexp_split_to_array(trim(draft_content), '\\s+'), 1)
           ELSE 0
         END
       ), 0)::int AS words_last_month
       FROM generation_jobs
       WHERE user_id = $1
         AND created_at >= date_trunc('month', now() - interval '1 month')
         AND created_at < date_trunc('month', now())`,
      [user.id]
    );
    const wordsLastMonth = usageResult.rows[0].words_last_month;
    const unused = Math.max(0, cap - wordsLastMonth);
    if (unused === 0) continue;

    const newBalance = Math.min(user.extra_words_balance + unused, cap);
    if (newBalance === user.extra_words_balance) continue;

    await pool.query("UPDATE users SET extra_words_balance = $1 WHERE id = $2", [newBalance, user.id]);
    updated += 1;
  }

  console.log(`[word-rollover] applied to ${updated}/${usersResult.rows.length} Max-plan account(s).`);
  return { checked: usersResult.rows.length, updated };
}
