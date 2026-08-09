import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";
import { sendMail } from "../services/email.js";
import { PLANS, DEFAULT_PLAN_ID } from "../config/plans.js";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export const authRouter = Router();

function issueToken(userId) {
  return jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: "7d" });
}

authRouter.post("/signup", async (req, res, next) => {
  try {
    const { name, email, password, academicLevel, aboutYou, newsletterOptIn } = req.body;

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
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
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

    const token = issueToken(user.id);
    res.status(201).json({
      token,
      user,
      styleExtractionWarning: extractionError,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "email and password are required." });
    }

    const result = await pool.query(
      "SELECT id, name, email, password_hash, academic_level FROM users WHERE email = $1",
      [email]
    );
    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = issueToken(user.id);
    delete user.password_hash;
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/forgot-password", async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: "email is required." });
    }

    const result = await pool.query("SELECT id, name FROM users WHERE email = $1", [email]);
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
        to: email,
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

authRouter.post("/reset-password", async (req, res, next) => {
  try {
    const { email, token, password } = req.body;
    if (!email || !token || !password) {
      return res.status(400).json({ error: "email, token, and password are all required." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const result = await pool.query(
      "SELECT id, reset_token_expires FROM users WHERE email = $1 AND reset_token = $2",
      [email, tokenHash]
    );
    const user = result.rows[0];
    if (!user || !user.reset_token_expires || new Date(user.reset_token_expires) < new Date()) {
      return res.status(400).json({ error: "This reset link is invalid or has expired." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await pool.query(
      "UPDATE users SET password_hash = $1, reset_token = NULL, reset_token_expires = NULL WHERE id = $2",
      [passwordHash, user.id]
    );

    res.json({ message: "Your password has been updated. You can now sign in." });
  } catch (err) {
    next(err);
  }
});
