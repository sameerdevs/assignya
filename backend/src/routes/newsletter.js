import { Router } from "express";
import { pool } from "../db/pool.js";
import { newsletterLimiter } from "../middleware/rateLimit.js";

export const newsletterRouter = Router();

const EMAIL_MAX = 200;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Public — no auth. Landing-page footer signup, for visitors who haven't
// (and may never) create an account. Explicit opt-in action (typing an
// email and clicking Subscribe), never pre-filled or pre-checked anywhere.
newsletterRouter.post("/subscribe", newsletterLimiter, async (req, res, next) => {
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!EMAIL_PATTERN.test(email) || email.length > EMAIL_MAX) {
      return res.status(400).json({ error: "A valid email address is required." });
    }

    await pool.query(
      "INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING",
      [email]
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
