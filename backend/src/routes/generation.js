import { Router } from "express";
import multer from "multer";
import path from "node:path";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { generationQueue } from "../services/queue.js";
import { parseUploadToText } from "../utils/parseUpload.js";

export const generationRouter = Router();
generationRouter.use(requireAuth);

const upload = multer({
  dest: path.resolve("uploads"),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const ALLOWED_OUTPUT_FORMATS = new Set(["docx", "pdf"]);

// List jobs for the dashboard.
generationRouter.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, task_brief, formatting_guidelines, output_format, tone_value,
              status, reviewed_at, output_file_url, created_at, completed_at
       FROM generation_jobs WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.userId]
    );
    res.json({ jobs: result.rows });
  } catch (err) {
    next(err);
  }
});

generationRouter.get("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM generation_jobs WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Job not found." });
    res.json({ job: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Create + enqueue a new generation job. Both the task brief and the
// formatting guidelines may be free text and/or an uploaded .docx/.pdf/.txt
// file (each parsed and appended to its respective field).
generationRouter.post(
  "/",
  upload.fields([
    { name: "briefFile", maxCount: 1 },
    { name: "guidelinesFile", maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const { taskBrief, formattingGuidelines, outputFormat, toneValue } = req.body;
      const format = outputFormat || "docx";

      if (!ALLOWED_OUTPUT_FORMATS.has(format)) {
        return res.status(400).json({ error: "outputFormat must be 'docx' or 'pdf'." });
      }

      const briefFile = req.files?.briefFile?.[0];
      const guidelinesFile = req.files?.guidelinesFile?.[0];

      let combinedBrief = taskBrief || "";
      if (briefFile) {
        const parsed = await parseUploadToText(briefFile);
        combinedBrief = [combinedBrief, parsed].filter(Boolean).join("\n\n");
      }
      if (!combinedBrief.trim()) {
        return res.status(400).json({
          error: "Provide a task brief as text and/or an uploaded file.",
        });
      }

      let combinedGuidelines = formattingGuidelines || "";
      if (guidelinesFile) {
        const parsed = await parseUploadToText(guidelinesFile);
        combinedGuidelines = [combinedGuidelines, parsed].filter(Boolean).join("\n\n");
      }

      const tone = Number.isFinite(Number(toneValue)) ? Number(toneValue) : 4;

      const result = await pool.query(
        `INSERT INTO generation_jobs
           (user_id, task_brief, formatting_guidelines, output_format, tone_value, status)
         VALUES ($1, $2, $3, $4, $5, 'queued')
         RETURNING *`,
        [req.userId, combinedBrief, combinedGuidelines || null, format, tone]
      );
      const job = result.rows[0];

      await generationQueue.add("generate-draft", { jobId: job.id });

      res.status(201).json({ job });
    } catch (err) {
      next(err);
    }
  }
);

// Re-run generation with an adjusted tone from the review screen. This
// re-queues the job for a fresh draft; it does NOT skip the review step —
// the job returns to `awaiting_review` once the worker finishes, same as
// the first pass.
generationRouter.post("/:id/regenerate", async (req, res, next) => {
  try {
    const { toneValue, sectionInstruction } = req.body;
    const existing = await pool.query(
      "SELECT * FROM generation_jobs WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId]
    );
    if (!existing.rows[0]) return res.status(404).json({ error: "Job not found." });
    if (existing.rows[0].status === "done") {
      return res.status(400).json({ error: "This job has already been exported and cannot be regenerated." });
    }

    const tone = Number.isFinite(Number(toneValue)) ? Number(toneValue) : existing.rows[0].tone_value;

    await pool.query(
      `UPDATE generation_jobs SET status = 'queued', tone_value = $1 WHERE id = $2`,
      [tone, req.params.id]
    );

    await generationQueue.add("generate-draft", {
      jobId: req.params.id,
      sectionInstruction: sectionInstruction || null,
      previousDraft: existing.rows[0].draft_content,
    });

    res.json({ status: "queued" });
  } catch (err) {
    next(err);
  }
});
