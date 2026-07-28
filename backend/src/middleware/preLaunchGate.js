import { env } from "../config/env.js";

// Blanket HTTP Basic Auth in front of the whole API while the product is
// pre-launch — a single shared credential, not a per-user account, since
// the point is keeping the public out entirely, not authenticating anyone
// specific. Only active when PRE_LAUNCH_GATE_PASSWORD is set, so it's a
// no-op (and can't accidentally lock anyone out) in any environment that
// hasn't opted in. /health is exempt so uptime checks/load balancers still
// work without credentials.
export function preLaunchGate(req, res, next) {
  if (!env.preLaunchGatePassword) return next();
  if (req.path === "/health") return next();

  const header = req.headers.authorization || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const [user, pass] = Buffer.from(encoded, "base64").toString("utf8").split(":");
    if (user === env.preLaunchGateUsername && pass === env.preLaunchGatePassword) {
      return next();
    }
  }

  res.set("WWW-Authenticate", 'Basic realm="Assignya (pre-launch)"');
  return res.status(401).send("Authentication required.");
}
