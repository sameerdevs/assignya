import { Router } from "express";
import bcrypt from "bcrypt";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";
import { getWordUsage } from "../services/wordUsage.js";
import { PLANS, getPlan } from "../config/plans.js";

export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get("/me", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, name, email, academic_level, created_at FROM users WHERE id = $1",
      [req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Academic level directly shapes how drafts are written (vocabulary,
// argument depth, citation expectations), so it needs to stay editable
// here even though it's collected once at signup.
accountRouter.put("/me", async (req, res, next) => {
  try {
    const { name, academicLevel } = req.body;
    if (!name || !academicLevel) {
      return res.status(400).json({ error: "name and academicLevel are both required." });
    }
    const result = await pool.query(
      `UPDATE users SET name = $1, academic_level = $2
       WHERE id = $3 RETURNING id, name, email, academic_level, created_at`,
      [name, academicLevel, req.userId]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

accountRouter.put("/password", async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "currentPassword and newPassword are both required." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    const result = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.userId]);
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });

    const matches = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!matches) return res.status(401).json({ error: "Current password is incorrect." });

    const newHash = await bcrypt.hash(newPassword, 12);
    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [newHash, req.userId]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Real usage stats (no billing system exists yet, so this reports actual
// activity rather than any fabricated plan/quota data), plus the word_limit
// quota (null until a package is assigned) so the dashboard can show usage
// against a real package once one exists.
accountRouter.get("/usage", async (req, res, next) => {
  try {
    const usage = await getWordUsage(req.userId);
    if (!usage) return res.status(404).json({ error: "User not found." });
    res.json({ usage });
  } catch (err) {
    next(err);
  }
});

// No billing/Stripe integration exists yet, so switching plans is
// self-serve and free — this just updates which tier's word_limit/feature
// gates (export.js, review.js, generation.js) apply to the account.
accountRouter.get("/plans", (req, res) => {
  res.json({ plans: Object.values(PLANS) });
});

accountRouter.put("/plan", async (req, res, next) => {
  try {
    const { planId } = req.body;
    if (!PLANS[planId]) {
      return res.status(400).json({ error: `Unknown plan "${planId}".` });
    }
    const plan = getPlan(planId);
    await pool.query("UPDATE users SET plan = $1, word_limit = $2 WHERE id = $3", [
      plan.id,
      plan.wordLimit,
      req.userId,
    ]);
    const usage = await getWordUsage(req.userId);
    res.json({ usage });
  } catch (err) {
    next(err);
  }
});

// Word packages beyond the monthly plan quota — self-serve for now (no
// Stripe/payment processing exists yet, same as plan-switching above).
// quantity must be a whole multiple of 1,000 so the price always divides
// cleanly; capped well above any realistic single purchase as a sanity
// backstop against a stray direct API call, not a real business limit.
const EXTRA_WORDS_MIN = 1000;
const EXTRA_WORDS_MAX = 500000;

accountRouter.post("/buy-words", async (req, res, next) => {
  try {
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(quantity) || quantity % 1000 !== 0 || quantity < EXTRA_WORDS_MIN || quantity > EXTRA_WORDS_MAX) {
      return res.status(400).json({
        error: `quantity must be a whole multiple of 1,000 between ${EXTRA_WORDS_MIN} and ${EXTRA_WORDS_MAX}.`,
      });
    }

    const planResult = await pool.query("SELECT plan FROM users WHERE id = $1", [req.userId]);
    if (!planResult.rows[0]) return res.status(404).json({ error: "User not found." });
    const plan = getPlan(planResult.rows[0].plan);
    if (plan.extraWordPrice == null) {
      return res.status(402).json({
        error: "Your current plan doesn't support buying extra words. Upgrade to Starter or above first.",
      });
    }

    const cost = Math.round((quantity / 1000) * plan.extraWordPrice * 100) / 100;

    await pool.query("UPDATE users SET extra_words_balance = extra_words_balance + $1 WHERE id = $2", [
      quantity,
      req.userId,
    ]);
    const usage = await getWordUsage(req.userId);
    // No real payment has actually happened yet — charged is always false
    // until Stripe is wired in. Surfaced explicitly so the frontend can be
    // honest about that instead of implying a real transaction occurred.
    res.json({ usage, purchase: { quantity, cost, charged: false } });
  } catch (err) {
    next(err);
  }
});

// The style profile is always visible and editable — never a black box.
accountRouter.get("/style-profile", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, raw_paragraph, extracted_attributes, updated_at FROM style_profiles WHERE user_id = $1",
      [req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "No style profile found." });
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Direct edit of the extracted attributes (e.g. user disagrees with the
// inferred vocabulary register or wants to add a connector word).
accountRouter.put("/style-profile", async (req, res, next) => {
  try {
    const { extractedAttributes } = req.body;
    if (!extractedAttributes || typeof extractedAttributes !== "object") {
      return res.status(400).json({ error: "extractedAttributes object is required." });
    }
    const result = await pool.query(
      `UPDATE style_profiles SET extracted_attributes = $1, updated_at = now()
       WHERE user_id = $2 RETURNING id, raw_paragraph, extracted_attributes, updated_at`,
      [JSON.stringify(extractedAttributes), req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "No style profile found." });
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Re-run extraction from a new (or edited) raw paragraph.
accountRouter.post("/style-profile/re-extract", async (req, res, next) => {
  try {
    const { rawParagraph } = req.body;
    const paragraph = rawParagraph || null;

    let paragraphToUse = paragraph;
    if (!paragraphToUse) {
      const existing = await pool.query(
        "SELECT raw_paragraph FROM style_profiles WHERE user_id = $1",
        [req.userId]
      );
      paragraphToUse = existing.rows[0]?.raw_paragraph;
    }
    if (!paragraphToUse) {
      return res.status(400).json({ error: "No paragraph available to extract from." });
    }

    const extractedAttributes = await extractStyleAttributes(paragraphToUse);
    const result = await pool.query(
      `UPDATE style_profiles
       SET raw_paragraph = $1, extracted_attributes = $2, updated_at = now()
       WHERE user_id = $3
       RETURNING id, raw_paragraph, extracted_attributes, updated_at`,
      [paragraphToUse, JSON.stringify(extractedAttributes), req.userId]
    );
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});
