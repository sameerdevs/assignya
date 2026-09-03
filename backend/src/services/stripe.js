import Stripe from "stripe";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

// Single shared client — created lazily so importing this module doesn't
// blow up in environments (e.g. a plain worker process) where
// STRIPE_SECRET_KEY isn't set and billing routes are never hit.
let _stripe = null;
export function getStripe() {
  if (!env.stripeSecretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }
  if (!_stripe) {
    _stripe = new Stripe(env.stripeSecretKey);
  }
  return _stripe;
}

// Every paid-tier action (checkout, portal) needs a Stripe Customer behind
// the account. Created on first use rather than at signup, since most
// accounts stay on the free plan and never need one.
export async function getOrCreateStripeCustomer(userId) {
  const result = await pool.query(
    "SELECT stripe_customer_id, email, name FROM users WHERE id = $1",
    [userId]
  );
  const user = result.rows[0];
  if (!user) throw new Error("User not found.");
  if (user.stripe_customer_id) return user.stripe_customer_id;

  const stripe = getStripe();
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name,
    metadata: { userId: String(userId) },
  });

  await pool.query("UPDATE users SET stripe_customer_id = $1 WHERE id = $2", [customer.id, userId]);
  return customer.id;
}

// Only the paid tiers have a Stripe Price behind them (see
// scripts/createStripeProducts.js) — Free has nothing to check out.
export function priceIdForPlan(planId) {
  return env.stripePriceIds[planId] || null;
}

// Reverse of the above — used by the webhook handler, which only gets a
// Stripe price id off the subscription object and needs to know which of
// our plan tiers that corresponds to.
export function planIdForPriceId(priceId) {
  return Object.entries(env.stripePriceIds).find(([, id]) => id === priceId)?.[0] || null;
}

// The single writer of subscription state onto a user row. Called from the
// webhook handler only (never from the checkout/portal routes directly) so
// plan/word_limit/subscription_status only ever change once Stripe has
// actually confirmed something — a route calling stripe.subscriptions.update
// just triggers the API call; this function (via the resulting
// customer.subscription.updated webhook) is what actually applies it.
// NOTE: neither this function nor revertUserToFree below may ever touch
// paid_invoice_count. That column is the referral program's anti-farming
// guard (see services/referrals.js) — it must climb monotonically for the
// life of the account, cancel-and-resubscribe included, or a "second month"
// discount could be re-earned by simply churning and rejoining.
export async function applySubscriptionToUser(subscription) {
  const priceId = subscription.items.data[0]?.price?.id;
  const planId = planIdForPriceId(priceId);
  if (!planId) {
    console.error(`[stripe] Subscription ${subscription.id} has unrecognized price ${priceId}; skipping.`);
    return;
  }
  const { PLANS } = await import("../config/plans.js");
  const plan = PLANS[planId];
  const periodEnd = subscription.current_period_end
    ? new Date(subscription.current_period_end * 1000)
    : null;

  await pool.query(
    `UPDATE users
     SET plan = $1, word_limit = $2, stripe_subscription_id = $3, subscription_status = $4, current_period_end = $5
     WHERE stripe_customer_id = $6`,
    [plan.id, plan.wordLimit, subscription.id, subscription.status, periodEnd, subscription.customer]
  );
}

// customer.subscription.deleted — the account had a paid subscription and
// it's now gone (cancellation, or Stripe gave up after failed-payment
// retries). Revert to Free rather than leaving a stale paid word_limit
// with no active billing behind it.
// See the note on applySubscriptionToUser above — paid_invoice_count is
// deliberately untouched here.
export async function revertUserToFree(subscription) {
  const { PLANS } = await import("../config/plans.js");
  const free = PLANS.free;
  await pool.query(
    `UPDATE users
     SET plan = $1, word_limit = $2, stripe_subscription_id = NULL, subscription_status = $3, current_period_end = NULL
     WHERE stripe_customer_id = $4`,
    [free.id, free.wordLimit, subscription.status, subscription.customer]
  );
}
