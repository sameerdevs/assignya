import { env } from "../config/env.js";

// Blanket shared-password gate in front of the whole API while the product
// is pre-launch — not a per-user account, since the point is keeping the
// public out entirely, not authenticating anyone specific. Only active when
// PRE_LAUNCH_GATE_PASSWORD is set, so it's a no-op (and can't accidentally
// lock anyone out) in any environment that hasn't opted in. /health is
// exempt so uptime checks/load balancers still work without credentials.
//
// Deliberately a custom header (X-Pre-Launch-Password), not HTTP Basic Auth
// over the standard Authorization header — that header is already used for
// the app's real per-user "Bearer <jwt>" auth (see middleware/auth.js), and
// Basic Auth there would collide with it and break real login entirely
// (the frontend's fetch calls can't send two different Authorization
// schemes on one header).
export function preLaunchGate(req, res, next) {
  if (!env.preLaunchGatePassword) return next();
  // Stripe calls this directly and has no way to send our custom header —
  // it's protected by signature verification instead (see
  // routes/stripeWebhook.js), which is a stronger guarantee anyway.
  if (req.path === "/health" || req.path === "/api/stripe/webhook") return next();

  if (req.headers["x-pre-launch-password"] === env.preLaunchGatePassword) {
    return next();
  }

  return res.status(401).json({ error: "Pre-launch access password required." });
}
