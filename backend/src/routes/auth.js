import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";

export const authRouter = Router();

function issueToken(userId) {
  return jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: "7d" });
}

authRouter.post("/signup", async (req, res, next) => {
  try {
    const { name, email, password, academicLevel, aboutYou, newsletterOptIn } = req.body;

    if (!name || !email || !password || !academicLevel || !aboutYou) {
      return res.status(400).json({
        error: "name, email, password, academicLevel, and aboutYou are all required.",
      });
    }
    const charCount = aboutYou.trim().length;
    if (charCount < 150 || charCount > 2000) {
      return res.status(400).json({
        error: `The "about you" paragraph must be 150-2000 characters (got ${charCount}).`,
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
    const userResult = await pool.query(
      `INSERT INTO users (name, email, password_hash, academic_level, newsletter_opt_in)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, academic_level, created_at, newsletter_opt_in`,
      [name, email, passwordHash, academicLevel || null, newsletterOptIn === true]
    );
    const user = userResult.rows[0];

    // Best-effort style extraction: signup should not hard-fail if the LLM
    // call errors (e.g. no API key configured in a dev environment). The
    // profile row is still created with an empty attributes object and the
    // user can trigger re-extraction or edit it manually later.
    let extractedAttributes = {};
    let extractionError = null;
    try {
      extractedAttributes = await extractStyleAttributes(aboutYou);
    } catch (err) {
      extractionError = err.message;
    }

    await pool.query(
      `INSERT INTO style_profiles (user_id, raw_paragraph, extracted_attributes)
       VALUES ($1, $2, $3)`,
      [user.id, aboutYou, JSON.stringify(extractedAttributes)]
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
