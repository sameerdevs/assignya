import { pool } from "../db/pool.js";
import { getPlan } from "../config/plans.js";

// Single source of truth for "how many words has this user generated this
// month, and how many are they allowed" — used both to render the usage
// ring (account.js) and to gate new generations (generation.js) so the two
// can never disagree about what a user's remaining balance is.
export async function getWordUsage(userId) {
  const result = await pool.query(
    `SELECT
       u.plan,
       u.word_limit,
       u.extra_words_balance,
       u.current_period_end,
       count(j.*)::int AS drafts_this_month,
       coalesce(sum(
         CASE WHEN j.draft_content IS NOT NULL
           THEN array_length(regexp_split_to_array(trim(j.draft_content), '\\s+'), 1)
           ELSE 0
         END
       ), 0)::int AS words_this_month
     FROM users u
     LEFT JOIN generation_jobs j
       ON j.user_id = u.id AND j.created_at >= date_trunc('month', now())
     WHERE u.id = $1
     GROUP BY u.plan, u.word_limit, u.extra_words_balance, u.current_period_end`,
    [userId]
  );
  if (!result.rows[0]) return null;
  const { plan, word_limit, extra_words_balance, current_period_end, drafts_this_month, words_this_month } =
    result.rows[0];
  const planConfig = getPlan(plan);
  // Purchased extra words are a standing credit on top of the monthly plan
  // quota (see generationWorker.js, which draws down extra_words_balance
  // once the plan quota for the month is used up) — added in here so
  // "words remaining" reflects the full picture, not just the plan alone.
  const wordsRemaining =
    word_limit == null ? null : Math.max(0, word_limit - words_this_month) + extra_words_balance;
  return {
    planId: planConfig.id,
    planName: planConfig.name,
    draftsThisMonth: drafts_this_month,
    wordsThisMonth: words_this_month,
    wordLimit: word_limit,
    extraWordsBalance: extra_words_balance,
    extraWordPrice: planConfig.extraWordPrice,
    wordsRemaining,
    // ISO string (or null on Free / no active subscription) — the
    // dashboard's plan badge turns this into "Renews in X days".
    renewsAt: current_period_end ? current_period_end.toISOString() : null,
  };
}

// No plan assigned (wordLimit === null) is treated the same as "no words
// left" — a user shouldn't be able to generate anything until a package is
// actually on their account, purchased or manually assigned. Purchased
// extra words count toward the total even after the monthly quota runs out.
export function hasWordsRemaining(usage) {
  if (!usage || usage.wordLimit == null) return false;
  return usage.wordsThisMonth < usage.wordLimit || usage.extraWordsBalance > 0;
}
