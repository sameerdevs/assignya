import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { completeText } from "../services/llmClient.js";
import { styleDescription } from "../services/generation/generate.js";
import { getUserPlan, planUpgradeError } from "../services/planGate.js";

export const reviewRouter = Router();
reviewRouter.use(requireAuth);

async function loadJob(jobId, userId) {
  const result = await pool.query(
    "SELECT * FROM generation_jobs WHERE id = $1 AND user_id = $2",
    [jobId, userId]
  );
  return result.rows[0];
}

// Direct manual edit of the draft Markdown from the Review/Edit screen.
// This never advances status past `awaiting_review` — only the explicit
// export action (routes/export.js) can move a job to `done`.
reviewRouter.patch("/:id/draft", async (req, res, next) => {
  try {
    const { draftContent } = req.body;
    if (typeof draftContent !== "string") {
      return res.status(400).json({ error: "draftContent (string) is required." });
    }
    const job = await loadJob(req.params.id, req.userId);
    if (!job) return res.status(404).json({ error: "Job not found." });
    if (job.status !== "awaiting_review") {
      return res.status(400).json({ error: `Job is '${job.status}', not awaiting review.` });
    }

    const result = await pool.query(
      `UPDATE generation_jobs SET draft_content = $1 WHERE id = $2 RETURNING *`,
      [draftContent, req.params.id]
    );
    res.json({ job: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Ask the LLM to rewrite one section of the draft in place, based on a short
// instruction (e.g. "make the intro more concise"). Distinct from the queued
// full-regeneration endpoint in generation.js — this is synchronous since
// it's scoped to a section and expected to be fast.
reviewRouter.post("/:id/regenerate-section", async (req, res, next) => {
  try {
    const { sectionHeading, instruction } = req.body;
    if (!sectionHeading || !instruction) {
      return res.status(400).json({ error: "sectionHeading and instruction are required." });
    }
    const job = await loadJob(req.params.id, req.userId);
    if (!job) return res.status(404).json({ error: "Job not found." });
    if (job.status !== "awaiting_review") {
      return res.status(400).json({ error: `Job is '${job.status}', not awaiting review.` });
    }

    const plan = await getUserPlan(req.userId);
    if (!plan.features.sectionRewrite) {
      return res.status(402).json(planUpgradeError("the section rewrite tool"));
    }

    const profileResult = await pool.query(
      "SELECT extracted_attributes FROM style_profiles WHERE user_id = $1",
      [req.userId]
    );
    const styleProfile = profileResult.rows[0]?.extracted_attributes || null;

    const rewritten = await completeText({
      system:
        "You revise a single section of a Markdown academic draft based on the " +
        "student's instruction. Match the student's own writing style profile below " +
        "so the revised section still sounds like their voice, not a generic rewrite. " +
        "Return ONLY the revised Markdown for that section (including its heading), " +
        "with no commentary.\n\n" +
        `Student's writing style profile (inform phrasing, never fabricate facts): ${styleDescription(styleProfile)}`,
      prompt:
        `Full draft:\n\n${job.draft_content}\n\n` +
        `Section to revise: "${sectionHeading}"\n` +
        `Instruction: ${instruction}`,
      maxTokens: 2000,
      tier: "main",
      jobId: job.id,
      action: "section_rewrite",
    });

    // Naive section replace: find the heading line and the next heading of
    // the same or higher level, replace that span with the rewritten text.
    const lines = job.draft_content.split("\n");
    const headingIdx = lines.findIndex((l) => l.trim() === sectionHeading.trim());
    let updatedDraft = job.draft_content;
    if (headingIdx !== -1) {
      const headingLevel = (lines[headingIdx].match(/^#+/) || ["#"])[0].length;
      let endIdx = lines.length;
      for (let i = headingIdx + 1; i < lines.length; i++) {
        const match = lines[i].match(/^(#+)\s/);
        if (match && match[1].length <= headingLevel) {
          endIdx = i;
          break;
        }
      }
      const newLines = [...lines.slice(0, headingIdx), rewritten.trim(), ...lines.slice(endIdx)];
      updatedDraft = newLines.join("\n");
    } else {
      // Heading not found verbatim — append the rewritten section for the
      // user to place manually rather than silently dropping it.
      updatedDraft = `${job.draft_content}\n\n${rewritten.trim()}`;
    }

    const result = await pool.query(
      `UPDATE generation_jobs SET draft_content = $1 WHERE id = $2 RETURNING *`,
      [updatedDraft, req.params.id]
    );
    res.json({ job: result.rows[0] });
  } catch (err) {
    next(err);
  }
});
