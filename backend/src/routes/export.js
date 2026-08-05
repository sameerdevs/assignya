import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { renderDocxToFile } from "../renderers/docxRenderer.js";
import { renderPdfToFile } from "../renderers/pdfRenderer.js";
import { buildDisclosureMetadata } from "../services/disclosureMetadata.js";
import { humanizeQueue } from "../services/queue.js";
import { getUserPlan, planUpgradeError } from "../services/planGate.js";
import { env } from "../config/env.js";

export const exportRouter = Router();
exportRouter.use(requireAuth);

const OUTPUT_DIR = path.resolve("output");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// Kicks off the external Assignya Humanizer API pass as a background job
// (see workers/humanizeWorker.js) rather than blocking this request on it —
// a full-document rewrite is a multi-section, multi-request operation that
// can run long. Moves the job into a transient "humanizing" status so the
// Review page can redirect to a live status screen (mirroring the one shown
// during initial draft generation) instead of the student staring at a
// spinning button. Lands back on "awaiting_review" either way once the
// worker finishes, so the existing Export card is what they see next.
// TEMPORARY, single-account exception (owner request) — lets
// sam290505@gmail.com re-humanize a job that's already been exported
// ("done"), not just one still awaiting review. Everyone else keeps the
// normal awaiting_review-only rule. Remove this once no longer needed.
const SPECIAL_ALLOW_DONE_HUMANIZE_USER_ID = "fd3aeed1-f179-4747-9d81-a3346112b582";

exportRouter.post("/:id/humanize", async (req, res, next) => {
  try {
    const jobResult = await pool.query(
      "SELECT * FROM generation_jobs WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId]
    );
    const job = jobResult.rows[0];
    if (!job) return res.status(404).json({ error: "Job not found." });
    const canHumanizeDone = job.status === "done" && req.userId === SPECIAL_ALLOW_DONE_HUMANIZE_USER_ID;
    if (job.status !== "awaiting_review" && !canHumanizeDone) {
      return res.status(400).json({
        error: `Job must be in 'awaiting_review' to humanize (currently '${job.status}').`,
      });
    }
    if (!job.draft_content) {
      return res.status(400).json({ error: "Job has no draft content to humanize." });
    }

    const plan = await getUserPlan(req.userId);
    if (!plan.features.humanizer) {
      return res.status(402).json(planUpgradeError("Assignya Humanizer™"));
    }

    const updated = await pool.query(
      `UPDATE generation_jobs
       SET status = 'humanizing', progress_stage = 'queued', progress_percent = 0, error_message = NULL
       WHERE id = $1
       RETURNING *`,
      [job.id]
    );
    await humanizeQueue.add("humanize-draft", { jobId: job.id });

    res.json({ job: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

// The ONLY endpoint that can move a job to `done`. This is the explicit,
// separate action the user takes from the Review/Edit screen — there is no
// path here from job creation directly to a file.
exportRouter.post("/:id", async (req, res, next) => {
  try {
    const jobResult = await pool.query(
      "SELECT * FROM generation_jobs WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId]
    );
    const job = jobResult.rows[0];
    if (!job) return res.status(404).json({ error: "Job not found." });

    const userResult = await pool.query("SELECT name FROM users WHERE id = $1", [req.userId]);
    const studentName = userResult.rows[0]?.name || null;

    // A 'done' job re-hitting this endpoint is a re-export (student wants a
    // fresh copy of the file), not a first-time review-to-export transition.
    if (job.status !== "awaiting_review" && job.status !== "done") {
      return res.status(400).json({
        error: `Job must be in 'awaiting_review' to export (currently '${job.status}'). The draft must be reviewed before it can be exported.`,
      });
    }
    if (!job.draft_content) {
      return res.status(400).json({ error: "Job has no draft content to export." });
    }

    const plan = await getUserPlan(req.userId);
    if (!plan.features.fullExport) {
      return res.status(402).json(planUpgradeError("full document export"));
    }

    // By the time this runs, draft_content already reflects any humanizing
    // the student chose (see POST /:id/humanize above) — this endpoint only
    // ever renders whatever text is currently on the job, it never calls
    // the humanizer itself.
    const draftContent = job.draft_content;

    // The Review page's Export card now offers a format dropdown (docx/pdf)
    // at export time rather than locking the student to whatever they chose
    // during generation. Falls back to the job's original format if omitted
    // or invalid (e.g. a re-export call from older frontend code).
    const requestedFormat = req.body?.format;
    const outputFormat = requestedFormat === "docx" || requestedFormat === "pdf" ? requestedFormat : job.output_format;

    const disclosureMetadata = buildDisclosureMetadata({
      jobId: job.id,
      model: env.openaiModel,
    });

    const filename = `${job.id}.${outputFormat}`;
    const outputPath = path.join(OUTPUT_DIR, filename);

    if (outputFormat === "docx") {
      await renderDocxToFile({
        markdown: draftContent,
        disclosureMetadata,
        studentName,
        documentTitle: job.title,
        formattingSpec: job.formatting_spec,
        outputPath,
      });
    } else {
      await renderPdfToFile({
        markdown: draftContent,
        disclosureMetadata,
        studentName,
        documentTitle: job.title,
        formattingSpec: job.formatting_spec,
        outputPath,
      });
    }

    const fileUrl = `/files/${filename}`;
    const updated = await pool.query(
      `UPDATE generation_jobs
       SET status = 'done',
           reviewed_at = COALESCE(reviewed_at, now()),
           completed_at = now(),
           disclosure_metadata = $1, output_file_url = $2,
           draft_content = $3, output_format = $4
       WHERE id = $5
       RETURNING *`,
      [JSON.stringify(disclosureMetadata), fileUrl, draftContent, outputFormat, job.id]
    );

    res.json({ job: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});
