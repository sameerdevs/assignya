import { pool } from "../db/pool.js";
import { planNameForLimit } from "../config/plans.js";

// Single source of truth for "how many words has this user generated this
// month, and how many are they allowed" — used both to render the usage
// ring (account.js) and to gate new generations (generation.js) so the two
// can never disagree about what a user's remaining balance is.
export async function getWordUsage(userId) {
  const result = await pool.query(
    `SELECT
       u.word_limit,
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
     GROUP BY u.word_limit`,
    [userId]
  );
  if (!result.rows[0]) return null;
  const { word_limit, drafts_this_month, words_this_month } = result.rows[0];
  return {
    draftsThisMonth: drafts_this_month,
    wordsThisMonth: words_this_month,
    wordLimit: word_limit,
    wordsRemaining: word_limit == null ? null : Math.max(0, word_limit - words_this_month),
    planName: planNameForLimit(word_limit),
  };
}

// No plan assigned (wordLimit === null) is treated the same as "no words
// left" — a user shouldn't be able to generate anything until a package is
// actually on their account, purchased or manually assigned.
export function hasWordsRemaining(usage) {
  if (!usage || usage.wordLimit == null) return false;
  return usage.wordsThisMonth < usage.wordLimit;
}
