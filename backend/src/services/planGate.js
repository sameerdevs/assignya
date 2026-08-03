import { pool } from "../db/pool.js";
import { getPlan } from "../config/plans.js";

// Shared by every route that needs to check a feature gate (export.js,
// review.js, generation.js) so the "look up this user's plan" query and
// fallback-to-free behavior lives in exactly one place.
export async function getUserPlan(userId) {
  const result = await pool.query("SELECT plan FROM users WHERE id = $1", [userId]);
  return getPlan(result.rows[0]?.plan);
}

// A single, consistently-worded 402 for any feature a plan doesn't include
// — upgradeHint names the specific feature so the frontend's error banner
// tells the student what to upgrade for, not just that something failed.
export function planUpgradeError(featureLabel) {
  return { error: `Your current plan doesn't include ${featureLabel}. Upgrade your plan in Account settings to unlock it.` };
}
