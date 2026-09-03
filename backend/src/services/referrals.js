import crypto from "crypto";
import { pool } from "../db/pool.js";

const CONVERSION_WINDOW_DAYS = 30;
const REWARD_PCT = 30;
const CODE_LENGTH = 8;
// Excludes visually ambiguous characters (0/O, 1/I) since this code gets
// read off a screen and typed, unlike the password-reset/verification
// tokens elsewhere in this codebase which are never manually entered.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class ReferralIneligibleError extends Error {}

function generateReferralCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

// Lazily creates a referral code for a paid-plan user, the same "created on
// first use" shape as getOrCreateStripeCustomer in services/stripe.js.
// Retries on the rare UNIQUE-constraint collision rather than pre-checking
// for one, matching how token generation elsewhere in this codebase (e.g.
// createVerificationToken in routes/auth.js) treats collisions as
// exceptional rather than routine.
export async function getOrCreateReferralCode(userId) {
  const result = await pool.query("SELECT plan, referral_code FROM users WHERE id = $1", [userId]);
  const user = result.rows[0];
  if (!user) throw new Error("User not found.");
  if (!["starter", "pro", "max"].includes(user.plan)) {
    throw new ReferralIneligibleError("Upgrade to a paid plan to get your referral link.");
  }
  if (user.referral_code) return user.referral_code;

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateReferralCode();
    const update = await pool.query(
      "UPDATE users SET referral_code = $1 WHERE id = $2 AND referral_code IS NULL RETURNING referral_code",
      [candidate, userId]
    ).catch((err) => {
      if (err.code === "23505") return { rows: [] }; // unique_violation — retry
      throw err;
    });
    if (update.rows[0]) return update.rows[0].referral_code;
    // Someone else's concurrent request already set it (or won the race on
    // the candidate code) — re-read rather than looping blindly.
    const recheck = await pool.query("SELECT referral_code FROM users WHERE id = $1", [userId]);
    if (recheck.rows[0]?.referral_code) return recheck.rows[0].referral_code;
  }
  throw new Error("Could not generate a unique referral code — try again.");
}

// Looks up the referrer for a code entered at signup. Returns null (rather
// than throwing) for an unknown code or a self-referral attempt — signup
// must never fail because of a bad/foreign referral code, it should just
// proceed without one. Matched by email since the referee has no account
// row yet at the point this is called.
export async function resolveReferrerForSignup(code, signupEmail) {
  if (!code) return null;
  const result = await pool.query(
    "SELECT id, email FROM users WHERE referral_code = $1",
    [code]
  );
  const referrer = result.rows[0];
  if (!referrer) return null;
  if (referrer.email.toLowerCase() === signupEmail.toLowerCase()) return null;
  return referrer.id;
}

export async function createPendingReferral({ referrerUserId, refereeUserId, code }) {
  await pool.query(
    `INSERT INTO referrals (referrer_user_id, referee_user_id, code, conversion_deadline)
     VALUES ($1, $2, $3, now() + interval '${CONVERSION_WINDOW_DAYS} days')`,
    [referrerUserId, refereeUserId, code]
  );
}

// Hooked from the checkout.session.completed (subscription) webhook branch
// once a referee's payment is confirmed. The `status = 'pending'` guard in
// the WHERE clause is what makes this safe to call more than once (webhook
// redelivery, or the same referee later switching plans again) — a second
// call simply updates zero rows.
export async function handleReferralConversion(refereeUserId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE referrals
          SET status = 'converted', converted_at = now()
        WHERE referee_user_id = $1 AND status = 'pending' AND conversion_deadline > now()
        RETURNING referrer_user_id`,
      [refereeUserId]
    );
    const referrerUserId = result.rows[0]?.referrer_user_id;
    if (referrerUserId) {
      await client.query(
        `UPDATE users SET referral_discount_balance_pct = referral_discount_balance_pct + $1
         WHERE id IN ($2, $3)`,
        [REWARD_PCT, referrerUserId, refereeUserId]
      );
      console.log(`[referrals] referral converted: referrer=${referrerUserId} referee=${refereeUserId}`);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

function maskEmail(email) {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const visible = local.slice(0, 1);
  return `${visible}${"*".repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

// Backs GET /account/referrals. Auto-creates the code for an eligible paid
// user; propagates ReferralIneligibleError for the frontend's upsell state.
export async function getReferralSummary(userId, appUrl) {
  const code = await getOrCreateReferralCode(userId);

  const rowsResult = await pool.query(
    `SELECT r.status, r.signup_at, r.converted_at, r.conversion_deadline, u.name, u.email
       FROM referrals r
       JOIN users u ON u.id = r.referee_user_id
      WHERE r.referrer_user_id = $1
      ORDER BY r.signup_at DESC`,
    [userId]
  );

  const referrals = rowsResult.rows.map((row) => ({
    status: row.status,
    refereeLabel: `${row.name?.split(" ")[0] || "Someone"} (${maskEmail(row.email)})`,
    signupAt: row.signup_at.toISOString(),
    convertedAt: row.converted_at ? row.converted_at.toISOString() : null,
    conversionDeadline: row.conversion_deadline.toISOString(),
  }));

  const stats = {
    signups: referrals.length,
    converted: referrals.filter((r) => r.status === "converted").length,
    pendingWithinWindow: referrals.filter(
      (r) => r.status === "pending" && new Date(r.conversionDeadline) > new Date()
    ).length,
  };

  const balanceResult = await pool.query(
    "SELECT referral_discount_balance_pct FROM users WHERE id = $1",
    [userId]
  );

  return {
    code,
    link: `${appUrl}/r/${code}`,
    stats,
    discountBalancePct: balanceResult.rows[0]?.referral_discount_balance_pct || 0,
    referrals,
  };
}

// Scheduled daily (see workers/billingWorker.js) — a friend who never
// converted within the 30-day window stops being eligible to convert later.
export async function expirePastDeadlineReferrals() {
  await pool.query(
    "UPDATE referrals SET status = 'expired' WHERE status = 'pending' AND conversion_deadline < now()"
  );
}
