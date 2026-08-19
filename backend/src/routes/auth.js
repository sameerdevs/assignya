import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";
import { sendMail } from "../services/email.js";
import { PLANS, DEFAULT_PLAN_ID } from "../config/plans.js";
import {
  loginLimiter,
  signupLimiter,
  passwordResetLimiter,
  passwordResetEmailLimiter,
  loginLockoutSeconds,
  recordLoginFailure,
  clearLoginFailures,
} from "../middleware/rateLimit.js";
import { asString } from "../utils/validation.js";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const EMAIL_MAX = 200;
const NAME_MAX = 120;
const PASSWORD_MIN = 8;
// bcrypt silently truncates at 72 bytes, so anything longer adds no
// security — but accepting megabyte "passwords" does hand out free CPU,
// since every login attempt then hashes the whole thing.
const PASSWORD_MAX = 200;

// A real bcrypt hash of a random string nobody holds, used only to spend the
// same CPU on a failed login as on a real one — see the login handler.
//
// Generated rather than hardcoded so it's guaranteed to be a valid hash at
// the current work factor: a malformed constant would make bcrypt.compare
// return immediately and quietly reopen the timing oracle this exists to
// close. Built lazily on first use rather than at import, so module load
// never blocks on a hash.
let dummyPasswordHash = null;
function getDummyPasswordHash() {
  if (!dummyPasswordHash) {
    dummyPasswordHash = bcrypt.hashSync(crypto.randomBytes(32).toString("hex"), 12);
  }
  return dummyPasswordHash;
}

export const authRouter = Router();

function issueToken(userId, tokenVersion = 0) {
  // tv is checked against users.token_version on every authenticated
  // request (see middleware/auth.js) — that's what makes a password change
  // able to revoke tokens that were already issued.
  return jwt.sign({ sub: userId, tv: tokenVersion }, env.jwtSecret, {
    expiresIn: "7d",
    algorithm: "HS256",
  });
}

authRouter.post("/signup", signupLimiter, async (req, res, next) => {
  try {
    const { newsletterOptIn } = req.body;
    // asString rejects the non-string JSON types (arrays, objects, numbers,
    // null) that would otherwise reach the query layer or a .trim() call.
    const name = asString(req.body.name, { maxLength: NAME_MAX });
    const email = asString(req.body.email, { maxLength: EMAIL_MAX })?.toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password : null;
    const academicLevel = asString(req.body.academicLevel, { maxLength: 100 });
    const aboutYou = asString(req.body.aboutYou, { maxLength: 5000 });

    if (!name || !email || !password || !academicLevel) {
      return res.status(400).json({
        error: "name, email, password, and academicLevel are all required.",
      });
    }
    // The writing sample is optional at signup now (see WritingSampleModal.jsx —
    // it's collected via a post-signup prompt instead, to cut signup friction).
    // Still enforce the length bounds if the student did provide one directly.
    const trimmedAboutYou = aboutYou?.trim() || "";
    if (trimmedAboutYou && (trimmedAboutYou.length < 150 || trimmedAboutYou.length > 2000)) {
      return res.status(400).json({
        error: `The "about you" paragraph must be 150-2000 characters (got ${trimmedAboutYou.length}).`,
      });
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return res
        .status(400)
        .json({ error: `Password must be between ${PASSWORD_MIN} and ${PASSWORD_MAX} characters.` });
    }

    // Case-insensitive, because the UNIQUE constraint on users.email is not:
    // without this, Foo@x.com and foo@x.com are two separate accounts, and a
    // user who signs up with one capitalisation and signs in with another
    // gets "invalid email or password" on a correct password. Every lookup
    // below matches on lower(email) for the same reason.
    const existing = await pool.query("SELECT id FROM users WHERE lower(email) = $1", [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const defaultPlan = PLANS[DEFAULT_PLAN_ID];
    const userResult = await pool.query(
      `INSERT INTO users (name, email, password_hash, academic_level, newsletter_opt_in, plan, word_limit)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, email, academic_level, created_at, newsletter_opt_in`,
      [name, email, passwordHash, academicLevel || null, newsletterOptIn === true, defaultPlan.id, defaultPlan.wordLimit]
    );
    const user = userResult.rows[0];

    // Best-effort style extraction: signup should not hard-fail if the LLM
    // call errors (e.g. no API key configured in a dev environment). The
    // profile row is still created with an empty attributes object and the
    // user can trigger re-extraction or edit it manually later. Skipped
    // entirely when no writing sample was given at signup — the row still
    // gets created (empty) so the post-signup prompt's re-extract call has
    // a row to UPDATE later.
    let extractedAttributes = {};
    let extractionError = null;
    if (trimmedAboutYou) {
      try {
        extractedAttributes = await extractStyleAttributes(trimmedAboutYou);
      } catch (err) {
        extractionError = err.message;
      }
    }

    await pool.query(
      `INSERT INTO style_profiles (user_id, raw_paragraph, extracted_attributes)
       VALUES ($1, $2, $3)`,
      [user.id, trimmedAboutYou, JSON.stringify(extractedAttributes)]
    );

    // A brand-new row is always at token_version 0.
    const token = issueToken(user.id, 0);
    res.status(201).json({
      token,
      user,
      styleExtractionWarning: extractionError,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const email = asString(req.body.email, { maxLength: EMAIL_MAX })?.toLowerCase();
    const password = typeof req.body.password === "string" ? req.body.password : null;
    if (!email || !password || password.length > PASSWORD_MAX) {
      return res.status(400).json({ error: "email and password are required." });
    }

    // Too many recent wrong passwords for this account. Checked before the
    // database and before bcrypt, so a locked account also costs an attacker
    // nothing to keep hitting — and costs us nothing to refuse.
    const lockedFor = await loginLockoutSeconds(email);
    if (lockedFor > 0) {
      return res.status(429).json({
        error: `Too many failed sign-in attempts for this account. Try again in ${Math.ceil(
          lockedFor / 60
        )} minute(s), or reset your password.`,
        retryAfterSeconds: lockedFor,
      });
    }

    const result = await pool.query(
      `SELECT id, name, email, password_hash, academic_level, token_version
         FROM users WHERE lower(email) = $1 ORDER BY created_at ASC LIMIT 1`,
      [email]
    );
    const user = result.rows[0];
    if (!user) {
      // Hash against a throwaway value anyway. Returning early here made an
      // unknown email answer in ~1ms and a known one in ~100ms (the bcrypt
      // work factor), which is a reliable oracle for enumerating who has an
      // account. Burning the same CPU on both paths removes the signal.
      await bcrypt.compare(password, getDummyPasswordHash());
      // Counted for unknown emails too, so the lockout can't be used to probe
      // which addresses are registered.
      await recordLoginFailure(email);
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await recordLoginFailure(email);
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // A correct password clears the counter immediately, so someone who
    // simply mistyped a few times isn't left waiting once they get it right.
    await clearLoginFailures(email);

    const token = issueToken(user.id, user.token_version);
    delete user.password_hash;
    delete user.token_version;
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/forgot-password", passwordResetLimiter, passwordResetEmailLimiter, async (req, res, next) => {
  try {
    const email = asString(req.body.email, { maxLength: EMAIL_MAX })?.toLowerCase();
    if (!email) {
      return res.status(400).json({ error: "email is required." });
    }

    const result = await pool.query(
      "SELECT id, name, email FROM users WHERE lower(email) = $1 ORDER BY created_at ASC LIMIT 1",
      [email]
    );
    const user = result.rows[0];

    // Same response whether or not the account exists — otherwise this
    // endpoint would let anyone check which emails are registered.
    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

      await pool.query("UPDATE users SET reset_token = $1, reset_token_expires = $2 WHERE id = $3", [
        tokenHash,
        expiresAt,
        user.id,
      ]);

      const resetUrl = `${env.appUrl}/reset-password?token=${rawToken}&email=${encodeURIComponent(email)}`;
      // Fire-and-forget: the client shouldn't be stuck waiting on the
      // response while sendMail's Resend API call is in flight — even a
      // couple seconds of that is bad UX to block the response on.
      sendMail({
        to: user.email,
        subject: "Reset your Assignya password",
        text: `Hi ${user.name || "there"},

We received a request to reset your Assignya password. Click the link below to choose a new one. It expires in 1 hour:

${resetUrl}

If you didn't request this, you can safely ignore this email; your password won't change.`,
      }).catch((err) => console.error("forgot-password: sendMail failed:", err.message));
    }

    res.json({ message: "If an account exists for that email, we've sent a password reset link." });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/reset-password", passwordResetLimiter, async (req, res, next) => {
  try {
    const email = asString(req.body.email, { maxLength: EMAIL_MAX })?.toLowerCase();
    const token = asString(req.body.token, { maxLength: 200 });
    const password = typeof req.body.password === "string" ? req.body.password : null;
    if (!email || !token || !password) {
      return res.status(400).json({ error: "email, token, and password are all required." });
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      return res
        .status(400)
        .json({ error: `Password must be between ${PASSWORD_MIN} and ${PASSWORD_MAX} characters.` });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const result = await pool.query(
      "SELECT id, reset_token_expires FROM users WHERE lower(email) = $1 AND reset_token = $2",
      [email, tokenHash]
    );
    const user = result.rows[0];
    if (!user || !user.reset_token_expires || new Date(user.reset_token_expires) < new Date()) {
      return res.status(400).json({ error: "This reset link is invalid or has expired." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    // Bumping token_version invalidates every JWT already issued for this
    // account. A password reset is normally someone locking an intruder
    // out; leaving the intruder's existing 7-day token working would defeat
    // the entire point of the reset.
    await pool.query(
      `UPDATE users
          SET password_hash = $1, reset_token = NULL, reset_token_expires = NULL,
              token_version = token_version + 1
        WHERE id = $2`,
      [passwordHash, user.id]
    );

    // Clears any failed-login cooldown on this account. The lockout message
    // tells people to reset their password, so the reset has to actually let
    // them back in rather than leaving them waiting out the window.
    await clearLoginFailures(email);

    res.json({ message: "Your password has been updated. You can now sign in." });
  } catch (err) {
    next(err);
  }
});
