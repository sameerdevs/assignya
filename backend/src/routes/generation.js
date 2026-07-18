import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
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
      `SELECT id, title, task_brief, formatting_guidelines, output_format, tone_value,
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

// Parses a set of uploaded files and joins them into one block of text,
// each labeled with its original filename so the model (and a human
// re-reading the combined text) can tell where each excerpt came from.
// multer writes uploads to disk regardless of outcome, so this also deletes
// each temp file once it's been parsed — otherwise they'd accumulate on
// every generation request indefinitely.
async function parseAndJoinFiles(files) {
  if (!files?.length) return "";
  const parsed = await Promise.all(
    files.map(async (file) => {
      try {
        const text = await parseUploadToText(file);
        return `--- ${file.originalname} ---\n${text}`;
      } finally {
        await fs.unlink(file.path).catch(() => {});
      }
    })
  );
  return parsed.join("\n\n");
}

// Create + enqueue a new generation job. Both the task brief and the
// formatting guidelines may be free text and/or multiple uploaded
// .docx/.pdf/.txt files (each parsed and appended to its respective field).
generationRouter.post(
  "/",
  upload.fields([
    { name: "briefFile", maxCount: 5 },
    { name: "guidelinesFile", maxCount: 5 },
    { name: "sampleFile", maxCount: 3 },
  ]),
  async (req, res, next) => {
    try {
      const {
        title,
        taskBrief,
        formattingGuidelines,
        outputFormat,
        toneValue,
        targetWordCount,
        citationStyle,
        academicLevel,
        fontFamily,
        fontSizePt,
        lineSpacing,
        marginInches,
      } = req.body;
      const format = outputFormat || "docx";

      if (!ALLOWED_OUTPUT_FORMATS.has(format)) {
        return res.status(400).json({ error: "outputFormat must be 'docx' or 'pdf'." });
      }

      const briefFiles = req.files?.briefFile || [];
      const guidelinesFiles = req.files?.guidelinesFile || [];
      const sampleFiles = req.files?.sampleFile || [];

      const parsedBriefFiles = await parseAndJoinFiles(briefFiles);
      const combinedBrief = [taskBrief, parsedBriefFiles].filter(Boolean).join("\n\n");
      if (!combinedBrief.trim()) {
        return res.status(400).json({
          error: "Provide a task brief as text and/or an uploaded file.",
        });
      }

      const parsedGuidelinesFiles = await parseAndJoinFiles(guidelinesFiles);
      const combinedGuidelines = [formattingGuidelines, parsedGuidelinesFiles]
        .filter(Boolean)
        .join("\n\n");

      // Optional reference sample — used by the model purely as a
      // structural/formatting inspiration, never as content to copy.
      const referenceSample = await parseAndJoinFiles(sampleFiles);

      const tone = Number.isFinite(Number(toneValue)) ? Number(toneValue) : 4;

      // Explicit, authoritative overrides from the Generate form's structured
      // fields (as opposed to values the LLM has to infer from prose
      // guidelines). These win over whatever formattingSpecExtraction.js
      // would otherwise guess — see generationWorker.js, where they're
      // merged in after extraction.
      const manualOverrides = {};
      if (Number.isFinite(Number(targetWordCount)) && Number(targetWordCount) > 0) {
        manualOverrides.target_word_count = Number(targetWordCount);
      }
      if (citationStyle?.trim()) manualOverrides.citation_style = citationStyle.trim();
      if (fontFamily?.trim()) manualOverrides.font_family = fontFamily.trim();
      if (Number.isFinite(Number(fontSizePt)) && Number(fontSizePt) > 0) {
        manualOverrides.font_size_pt = Number(fontSizePt);
      }
      if (["single", "1.5", "double"].includes(lineSpacing)) manualOverrides.line_spacing = lineSpacing;
      if (Number.isFinite(Number(marginInches)) && Number(marginInches) > 0) {
        manualOverrides.margin_inches = Number(marginInches);
      }
      // Not a formattingSpec field — a per-project override of the
      // account-level academic_level, used directly by the outline/draft
      // steps (see generationWorker.js).
      if (academicLevel?.trim()) manualOverrides.academic_level = academicLevel.trim();

      const result = await pool.query(
        `INSERT INTO generation_jobs
           (user_id, title, task_brief, formatting_guidelines, reference_sample, output_format, tone_value, manual_overrides, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'queued')
         RETURNING *`,
        [
          req.userId,
          title?.trim() || null,
          combinedBrief,
          combinedGuidelines || null,
          referenceSample || null,
          format,
          tone,
          JSON.stringify(manualOverrides),
        ]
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
