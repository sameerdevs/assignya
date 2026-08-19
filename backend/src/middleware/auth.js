import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { isUuid } from "../utils/validation.js";

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: "Missing authorization token." });
  }

  let payload;
  try {
    // Pinning the algorithm matters: without it, jsonwebtoken will honour
    // whatever `alg` the token itself declares, which is the basis of the
    // classic "alg: none" and HS256/RS256 confusion forgeries.
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ error: "Invalid or expired token." });
  }

  // A forged token can carry anything in `sub`; a non-UUID would otherwise
  // reach Postgres and raise a type error rather than a clean 401.
  if (!isUuid(payload.sub)) {
    return res.status(401).json({ error: "Invalid or expired token." });
  }

  try {
    // plan comes along for free in this existing lookup — no extra query —
    // so downstream rate limiters can scale their caps by tier without
    // hitting the database again on every request.
    const result = await pool.query(
      "SELECT token_version, plan, email_verified_at FROM users WHERE id = $1",
      [payload.sub]
    );
    const user = result.rows[0];
    // Deleted account, or a token minted before the user's last "log out
    // everywhere" event (password change / password reset — see
    // db/migrations/025_session_revocation_and_flags.sql). Without this
    // check a stolen 7-day token stayed valid even after the victim changed
    // their password specifically to stop it.
    if (!user || (payload.tv ?? 0) !== user.token_version) {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }
    req.userId = payload.sub;
    req.userPlanId = user.plan;
    // Rides along on the lookup above rather than costing requireVerifiedEmail
    // its own query. Deliberately not carried in the JWT: tokens live 7 days,
    // so a user who verified would stay blocked until their token happened to
    // be reissued.
    req.emailVerified = user.email_verified_at != null;
    next();
  } catch (err) {
    next(err);
  }
}

// Gate for the endpoints that actually cost money to serve. Deliberately NOT
// applied to login or to the app shell: an unverified user can still sign in
// and look around, they just can't spend our LLM budget. Blocking sign-in
// instead would strand people who simply hadn't checked their inbox yet, and
// turn every delayed email into a support ticket.
//
// Runs after requireAuth, which is what populates req.emailVerified.
export function requireVerifiedEmail(req, res, next) {
  if (!req.emailVerified) {
    // Distinct code so the frontend can tell this apart from an ordinary
    // 403 and show the "resend verification" prompt rather than a generic
    // permission error.
    return res.status(403).json({
      code: "EMAIL_NOT_VERIFIED",
      error: "Please confirm your email address before generating drafts. Check your inbox for the confirmation link.",
    });
  }
  next();
}
