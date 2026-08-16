// Static mirror of backend/src/config/plans.js for the public landing page,
// which can't call the authenticated GET /account/plans route. Marketing
// copy naturally duplicates backend config like this; keep the two in sync
// by hand if pricing/features ever change.
//
// TEST PRICING IS CURRENTLY ACTIVE — the paid tiers below show $0.50 rather
// than their real prices, to exercise the Stripe flow end to end at the
// smallest charge Stripe permits. Original values and the full revert
// procedure are in PRICING_TEST_MODE.md at the repo root. Revert before the
// site goes public.
export const PLAN_CARDS = [
  {
    id: "free",
    name: "Free",
    tagline: "Try Assignya out.",
    priceLabel: "$0",
    cta: "Get Free",
    wordsLabel: "100",
    extraWordsLabel: "—",
  },
  {
    id: "starter",
    name: "Starter",
    tagline: "For a few assignments a month.",
    priceLabel: "$0.50", // TEST — original "$20"
    cta: "Get Starter",
    wordsLabel: "20,000",
    extraWordsLabel: "$0.50 / 1,000", // TEST — original "$1.00 / 1,000"
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "For steady, ongoing coursework.",
    priceLabel: "$0.50", // TEST — original "$35"
    cta: "Get Pro",
    highlighted: true,
    wordsLabel: "50,000",
    extraWordsLabel: "$0.50 / 1,000", // TEST — original "$0.90 / 1,000"
  },
  {
    id: "max",
    name: "Max",
    tagline: "For a full semester of work.",
    priceLabel: "$0.50", // TEST — original "$80"
    cta: "Get Max",
    wordsLabel: "200,000",
    extraWordsLabel: "$0.50 / 1,000", // TEST — unchanged, was already $0.50
  },
];

// Every feature, for every plan — in the same order as PLAN_CARDS above.
// `true`/`false` render as a check/cross mark; a string renders as-is.
export const PLAN_FEATURE_ROWS = [
  { label: "Full document export", values: [false, true, true, true] },
  { label: "Real, verified citations", values: [false, true, true, true] },
  { label: "Style-matched drafts", values: [false, true, true, true] },
  { label: "Assignya Humanizer™ rewrite pass", values: [false, true, true, true] },
  { label: "Charts", values: [false, "Up to 3", "Unlimited", "Unlimited"] },
  { label: "Project history", values: [false, true, true, true] },
  { label: "Section rewrite tool", values: [false, true, true, true] },
  { label: "Priority generation", values: [false, false, true, true] },
  { label: "Dedicated support", values: [false, false, true, true] },
  { label: "Word rollover", values: [false, false, false, "Up to 1 month's worth"] },
];
