import { Router } from "express";
import bcrypt from "bcrypt";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";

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
// activity rather than any fabricated plan/quota data).
accountRouter.get("/usage", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         count(*)::int AS drafts_this_month,
         coalesce(sum(
           CASE WHEN draft_content IS NOT NULL
             THEN array_length(regexp_split_to_array(trim(draft_content), '\\s+'), 1)
             ELSE 0
           END
         ), 0)::int AS words_this_month
       FROM generation_jobs
       WHERE user_id = $1 AND created_at >= date_trunc('month', now())`,
      [req.userId]
    );
    res.json({
      usage: {
        draftsThisMonth: result.rows[0].drafts_this_month,
        wordsThisMonth: result.rows[0].words_this_month,
      },
    });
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
