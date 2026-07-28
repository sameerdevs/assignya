import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { renderDocxToFile } from "../renderers/docxRenderer.js";
import { renderPdfToFile } from "../renderers/pdfRenderer.js";
import { buildDisclosureMetadata } from "../services/disclosureMetadata.js";
import { env } from "../config/env.js";

export const exportRouter = Router();
exportRouter.use(requireAuth);

const OUTPUT_DIR = path.resolve("output");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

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

    const disclosureMetadata = buildDisclosureMetadata({
      jobId: job.id,
      model: env.openaiModel,
    });

    const filename = `${job.id}.${job.output_format}`;
    const outputPath = path.join(OUTPUT_DIR, filename);

    if (job.output_format === "docx") {
      await renderDocxToFile({
        markdown: job.draft_content,
        disclosureMetadata,
        studentName,
        documentTitle: job.title,
        formattingSpec: job.formatting_spec,
        outputPath,
      });
    } else {
      await renderPdfToFile({
        markdown: job.draft_content,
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
           disclosure_metadata = $1, output_file_url = $2
       WHERE id = $3
       RETURNING *`,
      [JSON.stringify(disclosureMetadata), fileUrl, job.id]
    );

    res.json({ job: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});
