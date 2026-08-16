// One-off setup script: creates a Stripe Product + recurring monthly Price
// for each paid tier in config/plans.js, then prints the Price IDs to paste
// into .env (STRIPE_PRICE_STARTER/STRIPE_PRICE_PRO/STRIPE_PRICE_MAX).
//
// Safe to re-run — each Product/Price pair is created with an idempotency
// key derived from the plan id, so Stripe returns the existing object
// instead of creating a duplicate if you run this again.
//
// Usage: node scripts/createStripeProducts.js
import Stripe from "stripe";
import { env } from "../src/config/env.js";
import { PLANS } from "../src/config/plans.js";

if (!env.stripeSecretKey) {
  console.error("STRIPE_SECRET_KEY is not set in .env — aborting.");
  process.exit(1);
}
if (env.stripeSecretKey.startsWith("sk_live_")) {
  console.error(
    "STRIPE_SECRET_KEY is a LIVE key. Refusing to run this setup script against " +
      "live mode — switch to a sk_test_... key first."
  );
  process.exit(1);
}

const stripe = new Stripe(env.stripeSecretKey);

const PAID_TIERS = ["starter", "pro", "max"];

async function main() {
  const results = {};

  for (const planId of PAID_TIERS) {
    const plan = PLANS[planId];

    const product = await stripe.products.create(
      { name: `Assignya ${plan.name}`, description: `${plan.wordLimitLabel} words/mo` },
      { idempotencyKey: `assignya-product-${planId}` }
    );

    const price = await stripe.prices.create(
      {
        product: product.id,
        unit_amount: Math.round(plan.price * 100),
        currency: "usd",
        recurring: { interval: "month" },
        // Explicit rather than left to inherit the account's "Default tax
        // behavior" setting (Settings > Tax) — that's dashboard state
        // someone could change later without noticing it silently flips how
        // every future price here displays tax. Exclusive means tax is
        // added on top of unit_amount at checkout, not baked into it.
        tax_behavior: "exclusive",
      },
      { idempotencyKey: `assignya-price-${planId}` }
    );

    results[planId] = price.id;
    console.log(`${planId}: product=${product.id} price=${price.id}`);
  }

  console.log("\nAdd these to backend/.env:\n");
  console.log(`STRIPE_PRICE_STARTER=${results.starter}`);
  console.log(`STRIPE_PRICE_PRO=${results.pro}`);
  console.log(`STRIPE_PRICE_MAX=${results.max}`);
}

main().catch((err) => {
  console.error("Failed to create Stripe products:", err.message);
  process.exit(1);
});
