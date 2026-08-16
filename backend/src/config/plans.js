// The site's 4-tier pricing model (Free / Starter / Pro / Max). Word limit
// stays the enforcement number `wordUsage.js` already joins against on
// `users.word_limit` — everything else here (price, feature flags) is new
// metadata layered on top so both the landing page's comparison table and
// backend feature gates (export.js, review.js, generation.js) can read from
// one shared source instead of hardcoding tier names in multiple places.
//
// Free's word_limit (100) isn't a real monthly budget — it's a short
// preview cap. No Stripe/billing integration exists yet, so a plan
// switch (see routes/account.js's PUT /account/plan) is self-serve and free
// of charge; it just updates which of these tiers a user's account points at.
export const PLANS = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    priceLabel: "$0/mo",
    wordLimit: 100,
    wordLimitLabel: "100 words",
    extraWordPrice: null,
    features: {
      fullExport: false,
      citations: false,
      styleMatched: false,
      humanizer: false,
      chartsMax: 0,
      history: false,
      sectionRewrite: false,
      priorityGeneration: false,
      wordRollover: false,
      dedicatedSupport: false,
    },
  },
  starter: {
    id: "starter",
    name: "Starter",
    // TEST PRICING — original: price 20, "$20/mo", extraWordPrice 1.0.
    // See PRICING_TEST_MODE.md to revert. 0.5 is Stripe's minimum charge
    // ($0.50 USD); anything lower is rejected outright.
    price: 0.5,
    priceLabel: "$0.50/mo",
    wordLimit: 20000,
    wordLimitLabel: "20,000",
    extraWordPrice: 0.5,
    features: {
      fullExport: true,
      citations: true,
      styleMatched: true,
      humanizer: true,
      chartsMax: 3,
      history: true,
      sectionRewrite: true,
      priorityGeneration: false,
      wordRollover: false,
      dedicatedSupport: false,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    // TEST PRICING — original: price 35, "$35/mo", extraWordPrice 0.9.
    // See PRICING_TEST_MODE.md to revert.
    price: 0.5,
    priceLabel: "$0.50/mo",
    wordLimit: 50000,
    wordLimitLabel: "50,000",
    extraWordPrice: 0.5,
    features: {
      fullExport: true,
      citations: true,
      styleMatched: true,
      humanizer: true,
      chartsMax: null, // unlimited
      history: true,
      sectionRewrite: true,
      priorityGeneration: true,
      wordRollover: false,
      dedicatedSupport: true,
    },
  },
  max: {
    id: "max",
    name: "Max",
    // TEST PRICING — original: price 80, "$80/mo". extraWordPrice was
    // already 0.5 and is unchanged. See PRICING_TEST_MODE.md to revert.
    price: 0.5,
    priceLabel: "$0.50/mo",
    wordLimit: 200000,
    wordLimitLabel: "200,000",
    extraWordPrice: 0.5,
    features: {
      fullExport: true,
      citations: true,
      styleMatched: true,
      humanizer: true,
      chartsMax: null, // unlimited
      history: true,
      sectionRewrite: true,
      priorityGeneration: true,
      wordRollover: true, // capped
      dedicatedSupport: true,
    },
  },
};

export const DEFAULT_PLAN_ID = "free";

export function getPlan(planId) {
  return PLANS[planId] || PLANS[DEFAULT_PLAN_ID];
}

// Legacy helper some older code (wordUsage.js) still calls with a raw word
// count rather than a plan id — kept so a user assigned a package the old
// way (before the `plan` column existed) still resolves to a sensible name.
export function planNameForLimit(limit) {
  if (limit == null) return null;
  const match = Object.values(PLANS).find((p) => p.wordLimit === limit);
  return match ? match.name : "Custom";
}
