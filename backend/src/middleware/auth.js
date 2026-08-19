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
    const result = await pool.query("SELECT token_version, plan FROM users WHERE id = $1", [
      payload.sub,
    ]);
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
    next();
  } catch (err) {
    next(err);
  }
}
