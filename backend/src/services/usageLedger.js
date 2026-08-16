import { pool } from "../db/pool.js";
import { getPlan } from "../config/plans.js";

// Every billable operation goes through here. Two rules make the quota
// actually hold, and both were missing before:
//
//   1. Consumption is recorded in usage_events, which nothing cascades
//      into — so deleting a project can no longer refund its own cost.
//   2. The check and the write happen in one transaction with the user row
//      locked (SELECT ... FOR UPDATE), so N concurrent requests against a
//      1-word balance can't all read "you have room" before any of them
//      writes. Previously the gate was a plain read followed much later by
//      an unrelated write, which 20 parallel requests sailed straight past.

// Words consumed in the current calendar month, counting reservations that
// are still in flight. Runs on the caller's client so it can participate in
// an open transaction (and see that transaction's own uncommitted rows).
async function wordsUsedThisMonth(client, userId, { excludeEventId = null } = {}) {
  const result = await client.query(
    `SELECT coalesce(sum(words), 0)::int AS used
       FROM usage_events
      WHERE user_id = $1
        AND created_at >= date_trunc('month', now())
        AND ($2::uuid IS NULL OR id <> $2::uuid)`,
    [userId, excludeEventId]
  );
  return result.rows[0].used;
}

/**
 * Atomically checks quota and, if there's room, writes a 'reserved' ledger
 * row for `words`. Returns { ok: true, eventId } or { ok: false, reason,
 * usage }. The reservation counts against quota immediately, so it must be
 * settled by commitReservation (real cost) or releaseReservation (work
 * failed) — a leaked reservation over-charges the user rather than
 * under-charging you, which is the safe direction to fail.
 */
export async function reserveWords({ userId, words, action, jobId = null }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Locks this user's row for the rest of the transaction. Any concurrent
    // reservation for the same user blocks here until we commit, which is
    // the entire fix for the parallel-request race.
    const userResult = await client.query(
      "SELECT plan, word_limit, extra_words_balance FROM users WHERE id = $1 FOR UPDATE",
      [userId]
    );
    if (!userResult.rows[0]) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "user_not_found" };
    }

    const { plan, word_limit: wordLimit, extra_words_balance: extraWords } = userResult.rows[0];

    // No plan on the account at all — not the same as "used it all", and
    // it gets a different message in the UI.
    if (wordLimit == null) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "no_plan", planId: getPlan(plan).id };
    }

    const used = await wordsUsedThisMonth(client, userId);
    const available = Math.max(0, wordLimit - used) + extraWords;

    if (words > available) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "insufficient_words", available, requested: words };
    }

    const inserted = await client.query(
      `INSERT INTO usage_events (user_id, job_id, action, words, status)
       VALUES ($1, $2, $3, $4, 'reserved')
       RETURNING id`,
      [userId, jobId, action, words]
    );

    await client.query("COMMIT");
    return { ok: true, eventId: inserted.rows[0].id };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Settles a reservation at its real cost and draws down any purchased
 * extra-words balance for the portion that overran the monthly plan quota.
 * Idempotent: committing an already-committed event is a no-op, so a worker
 * retry can't double-charge.
 */
export async function commitReservation(eventId, actualWords) {
  if (!eventId) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const eventResult = await client.query(
      "SELECT user_id, status FROM usage_events WHERE id = $1 FOR UPDATE",
      [eventId]
    );
    const event = eventResult.rows[0];
    if (!event || event.status === "committed") {
      await client.query("ROLLBACK");
      return;
    }

    const userResult = await client.query(
      "SELECT word_limit, extra_words_balance FROM users WHERE id = $1 FOR UPDATE",
      [event.user_id]
    );
    const user = userResult.rows[0];

    const words = Math.max(0, Math.round(actualWords) || 0);
    await client.query("UPDATE usage_events SET words = $1, status = 'committed' WHERE id = $2", [
      words,
      eventId,
    ]);

    // Purchased words are a standing credit consumed only once the monthly
    // plan quota is exhausted. Computed against usage excluding this event
    // so the event's own words aren't counted twice.
    if (user?.word_limit != null) {
      const usedByOthers = await wordsUsedThisMonth(client, event.user_id, { excludeEventId: eventId });
      const remainingInPlan = Math.max(0, user.word_limit - usedByOthers);
      const overage = Math.max(0, words - remainingInPlan);
      if (overage > 0) {
        await client.query(
          "UPDATE users SET extra_words_balance = GREATEST(extra_words_balance - $1, 0) WHERE id = $2",
          [overage, event.user_id]
        );
      }
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Drops a reservation whose work never produced anything billable (job
 * failed, provider errored). Best-effort by design: a failure to release
 * leaves the user over-charged but the system consistent, so callers log
 * rather than surface it.
 */
export async function releaseReservation(eventId) {
  if (!eventId) return;
  await pool.query("DELETE FROM usage_events WHERE id = $1 AND status = 'reserved'", [eventId]);
}

/**
 * One-shot charge for work that's already done and whose cost is known —
 * used where there's nothing to reserve against because the operation is
 * cheap and synchronous. Still subject to the caller's own quota check.
 */
export async function recordUsage({ userId, words, action, jobId = null }) {
  await pool.query(
    `INSERT INTO usage_events (user_id, job_id, action, words, status)
     VALUES ($1, $2, $3, $4, 'committed')`,
    [userId, jobId, action, Math.max(0, Math.round(words) || 0)]
  );
}

// Rough words-equivalent price for operations that aren't themselves a
// draft but still cost real provider tokens. Without these, outline
// generation and section rewrites were billed at exactly zero no matter how
// many times they were called — the single cheapest way to run up your bill
// was to sit on the outline endpoint, which never even created a job row.
export const OUTLINE_OPTIONS_WORD_COST = 400;
export const SECTION_REWRITE_MIN_WORD_COST = 250;
