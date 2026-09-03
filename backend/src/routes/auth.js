import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";
import { sendMail } from "../services/email.js";
import { resolveReferrerForSignup, createPendingReferral } from "../services/referrals.js";
import { PLANS, DEFAULT_PLAN_ID } from "../config/plans.js";
import {
  loginLimiter,
  signupLimiter,
  passwordResetLimiter,
  passwordResetEmailLimiter,
  loginLockoutSeconds,
  recordLoginFailure,
  clearLoginFailures,
  verificationEmailLimiter,
  googleAuthLimiter,
} from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/auth.js";
import { asString } from "../utils/validation.js";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
// Longer than the reset window above on purpose. A reset link is a live
// credential and should expire fast; a confirmation link only proves the
// inbox is reachable, and students routinely sign up on a phone and open
// mail hours later. Too short here just manufactures "expired link" support
// tickets on day one.
const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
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

// Mints a verification token pair: the raw value goes in the emailed link,
// only the hash is ever stored (same shape as the reset token below).
function createVerificationToken() {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS);
  return { rawToken, tokenHash, expiresAt };
}

// Fire-and-forget, matching forgot-password: signup shouldn't block its
// response on a Resend round-trip. A failed send is recoverable by the user
// through /resend-verification, so it must not fail the signup itself.
function sendVerificationEmail({ to, name, rawToken }) {
  const verifyUrl = `${env.appUrl}/verify-email?token=${rawToken}&email=${encodeURIComponent(to)}`;
  return sendMail({
    to,
    subject: "Confirm your Assignya email address",
    text: `Hi ${name || "there"},

Welcome to Assignya. Confirm this email address to start generating drafts:

${verifyUrl}

This link expires in 24 hours. If you didn't create an Assignya account, you can safely ignore this email.`,
  }).catch((err) => console.error("verification: sendMail failed:", err.message));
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
    const referralCode = asString(req.body.referralCode, { maxLength: 20 });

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
    const verification = createVerificationToken();
    const userResult = await pool.query(
      `INSERT INTO users (name, email, password_hash, academic_level, newsletter_opt_in, plan, word_limit,
                          verification_token, verification_token_expires)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, name, email, academic_level, created_at, newsletter_opt_in`,
      [name, email, passwordHash, academicLevel || null, newsletterOptIn === true, defaultPlan.id, defaultPlan.wordLimit,
       verification.tokenHash, verification.expiresAt]
    );
    const user = userResult.rows[0];

    // Best-effort referral capture: an unknown/foreign/self code must never
    // fail the signup itself — it just means the account isn't referred.
    if (referralCode) {
      try {
        const referrerUserId = await resolveReferrerForSignup(referralCode, email);
        if (referrerUserId) {
          await createPendingReferral({ referrerUserId, refereeUserId: user.id, code: referralCode });
          await pool.query("UPDATE users SET referred_by_user_id = $1 WHERE id = $2", [
            referrerUserId,
            user.id,
          ]);
        }
      } catch (err) {
        console.error("signup: referral capture failed:", err.message);
      }
    }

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

    sendVerificationEmail({ to: user.email, name: user.name, rawToken: verification.rawToken });

    // A brand-new row is always at token_version 0. Still issued despite the
    // account being unverified — the token gets them into the app shell, and
    // requireVerifiedEmail is what actually holds the expensive endpoints.
    const token = issueToken(user.id, 0);
    res.status(201).json({
      token,
      user: { ...user, email_verified: false },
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
      `SELECT id, name, email, password_hash, academic_level, token_version,
              (email_verified_at IS NOT NULL) AS email_verified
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

    // Google-only accounts have no hash (migration 027), and bcrypt.compare
    // throws on null rather than returning false. Answered with the same
    // generic message as a wrong password so this can't be used to probe
    // which addresses signed up through Google.
    if (!user.password_hash) {
      await bcrypt.compare(password, getDummyPasswordHash());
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

// ---------------------------------------------------------------------------
// Sign in with Google
// ---------------------------------------------------------------------------

// Lazily built so an unset GOOGLE_CLIENT_ID doesn't throw at import time —
// the feature is optional, and the route below answers 503 when it's off.
let googleClient = null;
function getGoogleClient() {
  if (!googleClient) googleClient = new OAuth2Client(env.googleClientId);
  return googleClient;
}

// Handles both signup and login: Google is the one who knows whether this
// person already exists, so splitting it into two endpoints would just mean
// the frontend guessing and getting it wrong half the time.
//
// Takes an ID token (a JWT Google signed), not an authorization code.
// verifyIdToken checks the signature against Google's rotating public keys
// plus the audience and expiry, so a forged or replayed-from-another-app
// token is rejected here rather than becoming an account.
authRouter.post("/google", googleAuthLimiter, async (req, res, next) => {
  try {
    if (!env.googleClientId) {
      return res.status(503).json({ error: "Google sign-in is not configured on this server." });
    }
    const credential = asString(req.body.credential, { maxLength: 4000 });
    if (!credential) {
      return res.status(400).json({ error: "credential is required." });
    }

    let payload;
    try {
      const ticket = await getGoogleClient().verifyIdToken({
        idToken: credential,
        audience: env.googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      // Deliberately not echoing the library's message: it distinguishes
      // expired-vs-wrong-audience-vs-bad-signature, which is more detail than
      // an unauthenticated caller needs about why their forgery failed.
      return res.status(401).json({ error: "Could not verify that Google sign-in. Please try again." });
    }

    // email_verified false means Google itself hasn't confirmed the address.
    // Trusting it anyway would let someone claim an address they don't own
    // and, through the linking branch below, walk into an existing account.
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      return res.status(401).json({ error: "Your Google account doesn't have a verified email address." });
    }

    const googleSub = payload.sub;
    const email = payload.email.toLowerCase();
    const name = payload.name?.slice(0, NAME_MAX) || email.split("@")[0];

    // Match on sub first, then fall back to email. The fallback is what links
    // a Google sign-in to an account that was originally created with a
    // password — safe only because Google vouched for the address above.
    const existing = await pool.query(
      `SELECT id, name, email, academic_level, token_version, google_sub,
              (email_verified_at IS NOT NULL) AS email_verified
         FROM users
        WHERE google_sub = $1 OR lower(email) = $2
        ORDER BY (google_sub = $1) DESC, created_at ASC
        LIMIT 1`,
      [googleSub, email]
    );
    const found = existing.rows[0];

    if (found) {
      // Backfill google_sub on first Google sign-in for a password account,
      // so subsequent logins match on sub and survive an email rename.
      // Confirming the address at the same time: reaching this branch means
      // Google verified it, which is exactly what our own emailed link proves.
      if (!found.google_sub) {
        await pool.query(
          `UPDATE users SET google_sub = $1, email_verified_at = COALESCE(email_verified_at, now())
            WHERE id = $2`,
          [googleSub, found.id]
        );
      }
      const token = issueToken(found.id, found.token_version);
      delete found.token_version;
      delete found.google_sub;
      return res.json({ token, user: { ...found, email_verified: true }, isNewUser: false });
    }

    // New account. password_hash stays NULL (see migration 027) and
    // academic_level is unset — Google doesn't supply it, and every consumer
    // already falls back to "not specified" (see generation/generate.js), so
    // it's collected later in Account settings rather than blocking signup.
    const defaultPlan = PLANS[DEFAULT_PLAN_ID];
    const inserted = await pool.query(
      `INSERT INTO users (name, email, google_sub, plan, word_limit, email_verified_at, newsletter_opt_in)
       VALUES ($1, $2, $3, $4, $5, now(), $6)
       RETURNING id, name, email, academic_level, created_at, newsletter_opt_in`,
      [name, email, googleSub, defaultPlan.id, defaultPlan.wordLimit, req.body.newsletterOptIn === true]
    );
    const user = inserted.rows[0];

    // Mirrors the password signup path's best-effort referral capture (see
    // POST /signup above) — a Google-signup friend should convert a referral
    // too, not just a password one.
    const referralCode = asString(req.body.referralCode, { maxLength: 20 });
    if (referralCode) {
      try {
        const referrerUserId = await resolveReferrerForSignup(referralCode, email);
        if (referrerUserId) {
          await createPendingReferral({ referrerUserId, refereeUserId: user.id, code: referralCode });
          await pool.query("UPDATE users SET referred_by_user_id = $1 WHERE id = $2", [
            referrerUserId,
            user.id,
          ]);
        }
      } catch (err) {
        console.error("google signup: referral capture failed:", err.message);
      }
    }

    // Mirrors the password signup path: the post-signup writing-sample prompt
    // does an UPDATE, so the row has to exist for it to have something to
    // update.
    await pool.query(
      `INSERT INTO style_profiles (user_id, raw_paragraph, extracted_attributes)
       VALUES ($1, '', '{}'::jsonb)`,
      [user.id]
    );

    const token = issueToken(user.id, 0);
    res.status(201).json({ token, user: { ...user, email_verified: true }, isNewUser: true });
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

// Redeems the token from the emailed link. Unauthenticated on purpose: the
// link gets opened in whatever browser the user's mail app hands it to,
// which very often isn't the one holding their session.
authRouter.post("/verify-email", passwordResetLimiter, async (req, res, next) => {
  try {
    const email = asString(req.body.email, { maxLength: EMAIL_MAX })?.toLowerCase();
    const token = asString(req.body.token, { maxLength: 200 });
    if (!email || !token) {
      return res.status(400).json({ error: "email and token are both required." });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const result = await pool.query(
      // ORDER BY / LIMIT mirrors the login lookup: users.email's UNIQUE
      // constraint is case-sensitive, so two rows differing only in case can
      // exist, and this has to resolve to the same account login would pick.
      `SELECT id, email_verified_at, verification_token, verification_token_expires
       FROM users WHERE lower(email) = $1 ORDER BY created_at ASC LIMIT 1`,
      [email]
    );
    const user = result.rows[0];

    // Idempotent: mail clients prefetch links and users double-click them,
    // so a second redemption of an already-confirmed address is a success,
    // not an error. Checked before the token comparison because the token
    // is wiped on first use and would otherwise fail the match below.
    if (user?.email_verified_at) {
      return res.json({ message: "Your email address is already confirmed.", alreadyVerified: true });
    }

    if (
      !user ||
      !user.verification_token ||
      user.verification_token !== tokenHash ||
      !user.verification_token_expires ||
      new Date(user.verification_token_expires) < new Date()
    ) {
      return res.status(400).json({ error: "This confirmation link is invalid or has expired." });
    }

    await pool.query(
      `UPDATE users SET email_verified_at = now(), verification_token = NULL,
                        verification_token_expires = NULL
       WHERE id = $1`,
      [user.id]
    );

    res.json({ message: "Your email address is confirmed. You can start generating drafts." });
  } catch (err) {
    next(err);
  }
});

// Authenticated rather than taking an email in the body: the caller is
// already signed in when the in-app banner offers this, and keying off the
// session means this endpoint can't be used to probe which addresses are
// registered or to spray mail at an inbox that never signed up.
authRouter.post("/resend-verification", requireAuth, verificationEmailLimiter, async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, name, email, email_verified_at FROM users WHERE id = $1",
      [req.userId]
    );
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: "User not found." });
    if (user.email_verified_at) {
      return res.json({ message: "Your email address is already confirmed.", alreadyVerified: true });
    }

    // Fresh token on every resend, which also invalidates the previous
    // link — otherwise an old email forwarded to someone else stays live.
    const verification = createVerificationToken();
    await pool.query(
      "UPDATE users SET verification_token = $1, verification_token_expires = $2 WHERE id = $3",
      [verification.tokenHash, verification.expiresAt, user.id]
    );

    sendVerificationEmail({ to: user.email, name: user.name, rawToken: verification.rawToken });

    res.json({ message: "Confirmation email sent. Check your inbox." });
  } catch (err) {
    next(err);
  }
});
