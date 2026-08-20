// Comp a plan onto an existing account, without Stripe.
//
// Built for the UGC creators we're onboarding: they need a real Max account
// to film with, but there's no payment to take, so routing them through
// Checkout would mean either charging them or minting a fake subscription.
// plan/word_limit are the source of truth for every feature gate (see
// services/planGate.js and 021_stripe_billing.sql's header), so writing
// those two columns directly is all a comp account actually needs.
//
// Deliberately a script rather than an email check in config/plans.js: a
// hardcoded address in application code is a standing privilege backdoor,
// and it would grant the plan to whoever signs up with that address rather
// than to the person we meant.
//
// The stripe_* columns are left alone on purpose. A comped account has no
// subscription, so routes/stripeWebhook.js has nothing to match it against
// and can never overwrite the plan set here.
//
// Usage: node scripts/grantPlan.js <email> [planId]   (planId defaults to max)
import { pool } from "../src/db/pool.js";
import { PLANS } from "../src/config/plans.js";

const [emailArg, planArg = "max"] = process.argv.slice(2);

if (!emailArg) {
  console.error("Usage: node scripts/grantPlan.js <email> [planId]");
  console.error(`planId is one of: ${Object.keys(PLANS).join(", ")} (default: max)`);
  process.exit(1);
}

const email = emailArg.trim().toLowerCase();
const plan = PLANS[planArg];

if (!plan) {
  console.error(`Unknown plan "${planArg}". Valid plans: ${Object.keys(PLANS).join(", ")}`);
  process.exit(1);
}

async function main() {
  // lower(email) to match how routes/auth.js resolves an account: the UNIQUE
  // constraint on users.email is case-sensitive, so ORDER BY created_at
  // picks the same row login would if two casings somehow both exist.
  const found = await pool.query(
    `SELECT id, name, email, plan, word_limit, email_verified_at, stripe_subscription_id
       FROM users WHERE lower(email) = $1 ORDER BY created_at ASC LIMIT 1`,
    [email]
  );
  const user = found.rows[0];

  if (!user) {
    console.error(`No account found for ${email}.`);
    console.error("The account has to sign up through the normal flow first, then re-run this.");
    process.exit(1);
  }

  // Changing the plan out from under a live subscription would leave Stripe
  // billing for one tier while the app grants another, and the next webhook
  // would silently revert this anyway. Refuse rather than create that mess.
  if (user.stripe_subscription_id) {
    console.error(
      `${email} has an active Stripe subscription (${user.stripe_subscription_id}).\n` +
        "Refusing to overwrite a paying account's plan — cancel the subscription in " +
        "Stripe first if this really is meant to become a comped account."
    );
    process.exit(1);
  }

  // Comped accounts are ours, and making the creator go dig a confirmation
  // link out of an inbox before they can film is pointless friction —
  // generation is gated on email_verified_at (middleware/auth.js), so mark
  // it here if signup hasn't already.
  const result = await pool.query(
    `UPDATE users
        SET plan = $1, word_limit = $2, email_verified_at = COALESCE(email_verified_at, now())
      WHERE id = $3
      RETURNING plan, word_limit, (email_verified_at IS NOT NULL) AS email_verified`,
    [plan.id, plan.wordLimit, user.id]
  );
  const updated = result.rows[0];

  console.log(`Granted ${plan.name} to ${user.email} (${user.name}).`);
  console.log(`  plan:       ${user.plan ?? "none"} -> ${updated.plan}`);
  console.log(`  word_limit: ${user.word_limit ?? "none"} -> ${updated.word_limit}`);
  console.log(`  verified:   ${user.email_verified_at ? "already" : "set now"}`);
}

main()
  .catch((err) => {
    console.error("Failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
