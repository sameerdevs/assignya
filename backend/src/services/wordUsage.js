import { pool } from "../db/pool.js";
import { getPlan } from "../config/plans.js";

// Single source of truth for "how many words has this user consumed this
// month, and how many are they allowed" — used both to render the usage
// ring (account.js) and to gate new work (generation.js, review.js,
// export.js) so the two can never disagree.
//
// Reads usage_events, NOT generation_jobs. Summing live job rows (the
// previous implementation) meant a deleted project refunded its own cost:
// generate, copy the draft out, delete the project, quota back to zero.
// See db/migrations/024_usage_ledger.sql.
export async function getWordUsage(userId) {
  const result = await pool.query(
    `SELECT
       u.plan,
       u.word_limit,
       u.extra_words_balance,
       u.current_period_end,
       (SELECT count(*)::int
          FROM usage_events e
         WHERE e.user_id = u.id
           AND e.action IN ('draft', 'regenerate')
           AND e.created_at >= date_trunc('month', now())) AS drafts_this_month,
       (SELECT coalesce(sum(e.words), 0)::int
          FROM usage_events e
         WHERE e.user_id = u.id
           AND e.created_at >= date_trunc('month', now())) AS words_this_month
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  if (!result.rows[0]) return null;

  const {
    plan,
    word_limit: wordLimit,
    extra_words_balance: extraWordsBalance,
    current_period_end: currentPeriodEnd,
    drafts_this_month: draftsThisMonth,
    words_this_month: wordsThisMonth,
  } = result.rows[0];

  const planConfig = getPlan(plan);
  const wordsRemaining =
    wordLimit == null ? null : Math.max(0, wordLimit - wordsThisMonth) + extraWordsBalance;

  return {
    planId: planConfig.id,
    planName: planConfig.name,
    draftsThisMonth,
    wordsThisMonth,
    wordLimit,
    extraWordsBalance,
    extraWordPrice: planConfig.extraWordPrice,
    wordsRemaining,
    // ISO string (or null on Free / no active subscription) — the
    // dashboard's plan badge turns this into "Renews in X days".
    renewsAt: currentPeriodEnd ? currentPeriodEnd.toISOString() : null,
  };
}

// No plan assigned (wordLimit === null) is treated the same as "no words
// left" — a user shouldn't be able to generate anything until a package is
// actually on their account, purchased or manually assigned. Purchased
// extra words count toward the total even after the monthly quota runs out.
//
// This is the cheap read-only check used for UI and for early rejection.
// The authoritative, race-free check is reserveWords() in usageLedger.js —
// anything that actually spends money must go through that, not this.
export function hasWordsRemaining(usage) {
  if (!usage || usage.wordLimit == null) return false;
  return usage.wordsThisMonth < usage.wordLimit || usage.extraWordsBalance > 0;
}
