// Word packages: the only thing that varies per plan is how many words a
// user gets per month. No price/billing-cycle data lives here yet — that
// comes with the Stripe integration; this just needs to already know how to
// recognize a package by its word count once one is assigned.
export const WORD_PACKAGES = { 20000: "Starter", 50000: "Standard", 200000: "Pro" };

export function planNameForLimit(limit) {
  if (limit == null) return null;
  return WORD_PACKAGES[limit] || "Custom";
}
