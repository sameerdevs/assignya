// The site's 4-tier pricing model (Free / Starter / Pro / Max). Word limit
// stays the enforcement number `wordUsage.js` already joins against on
// `users.word_limit` — everything else here (price, feature flags) is new
// metadata layered on top so both the landing page's comparison table and
// backend feature gates (export.js, review.js, generation.js) can read from
// one shared source instead of hardcoding tier names in multiple places.
//
// Free no longer generates any actual draft content at all — it only lets a
// student go through the brief -> outline-options flow, then hits a paywall
// the moment they'd otherwise start real draft generation (see
// generation.js's POST / gate on features.draftGeneration, and
// OutlineSelect.jsx's paywall for the frontend side of the same rule).
// word_limit (1200) isn't a real drafting budget either — it exists only so
// a Free account can afford a handful of outline-options calls per month
// (see usageLedger.js's flat OUTLINE_OPTIONS_WORD_COST), not so it can
// afford to write anything. No Stripe/billing integration exists yet, so a
// plan switch (see routes/account.js's PUT /account/plan) is self-serve and
// free of charge; it just updates which of these tiers a user's account
// points at.
export const PLANS = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    priceLabel: "$0/mo",
    wordLimit: 1200,
    wordLimitLabel: "Outline previews only",
    extraWordPrice: null,
    features: {
      draftGeneration: false,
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
      draftsPerHour: 5,
      outlinesPerHour: 10,
      rewritesPerHour: 10,
      humanizesPerHour: 3,
    },
  },
  starter: {
    id: "starter",
    name: "Starter",
    price: 20,
    priceLabel: "$20/mo",
    wordLimit: 20000,
    wordLimitLabel: "20,000",
    extraWordPrice: 1.0,
    features: {
      draftGeneration: true,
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
      draftsPerHour: 20,
      outlinesPerHour: 50,
      rewritesPerHour: 60,
      humanizesPerHour: 20,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    price: 35,
    priceLabel: "$35/mo",
    wordLimit: 50000,
    wordLimitLabel: "50,000",
    extraWordPrice: 0.9,
    features: {
      draftGeneration: true,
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
      draftsPerHour: 40,
      outlinesPerHour: 100,
      rewritesPerHour: 120,
      humanizesPerHour: 40,
    },
  },
  max: {
    id: "max",
    name: "Max",
    price: 80,
    priceLabel: "$80/mo",
    wordLimit: 200000,
    wordLimitLabel: "200,000",
    extraWordPrice: 0.5,
    features: {
      draftGeneration: true,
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
      draftsPerHour: 80,
      outlinesPerHour: 200,
      rewritesPerHour: 240,
      humanizesPerHour: 80,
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
