import { Worker } from "bullmq";
import { connection, GENERATION_QUEUE_NAME } from "../services/queue.js";
import { pool } from "../db/pool.js";
import { generateDraft } from "../services/draftGeneration.js";
import { extractFormattingSpec } from "../services/formattingSpecExtraction.js";

async function processJob(job) {
  const { jobId, sectionInstruction, previousDraft } = job.data;

  const jobRow = await pool.query("SELECT * FROM generation_jobs WHERE id = $1", [jobId]);
  const genJob = jobRow.rows[0];
  if (!genJob) {
    console.warn(`Job ${jobId} no longer exists, skipping.`);
    return;
  }

  await pool.query("UPDATE generation_jobs SET status = 'running' WHERE id = $1", [jobId]);

  try {
    const profileResult = await pool.query(
      "SELECT extracted_attributes FROM style_profiles WHERE user_id = $1",
      [genJob.user_id]
    );
    const styleProfile = profileResult.rows[0]?.extracted_attributes || null;

    const userResult = await pool.query("SELECT academic_level FROM users WHERE id = $1", [
      genJob.user_id,
    ]);
    // A per-project override from the Generate form's structured fields
    // wins over the account-level default — the student may generate at a
    // different level than their profile default for a specific project.
    const overrides = genJob.manual_overrides || {};
    const academicLevel = overrides.academic_level || userResult.rows[0]?.academic_level || null;

    // Extract once per job and cache — this is what turns "the guidelines
    // say 7-10 pages, Times New Roman 12pt" from prose the renderer can't
    // see into a concrete word-count target and font/size the renderer
    // actually applies. Reused across regenerations of the same job so we
    // don't re-run this extraction (and its cost) on every tone tweak.
    //
    // Explicit overrides from the Generate form's structured dropdowns win
    // over whatever extraction inferred from prose guidelines — a dropdown
    // selection is authoritative, an LLM's reading of a PDF is a guess.
    let formattingSpec = genJob.formatting_spec;
    if (!formattingSpec) {
      const extracted = await extractFormattingSpec(genJob.formatting_guidelines, academicLevel);
      formattingSpec = { ...extracted, ...overrides };
      delete formattingSpec.academic_level; // not a formattingSpec field, handled separately above
      await pool.query("UPDATE generation_jobs SET formatting_spec = $1 WHERE id = $2", [
        JSON.stringify(formattingSpec),
        jobId,
      ]);
    }

    const draftMarkdown = await generateDraft({
      taskBrief: genJob.task_brief,
      formattingGuidelines: genJob.formatting_guidelines,
      referenceSample: genJob.reference_sample,
      toneValue: genJob.tone_value,
      styleProfile,
      academicLevel,
      formattingSpec,
      sectionInstruction,
      previousDraft,
    });

    // Lands in awaiting_review — never auto-advances to done. The user must
    // land on the Review/Edit screen and take an explicit export action.
    await pool.query(
      `UPDATE generation_jobs SET status = 'awaiting_review', draft_content = $1 WHERE id = $2`,
      [draftMarkdown, jobId]
    );
  } catch (err) {
    console.error(`Generation failed for job ${jobId}:`, err);
    await pool.query(
      `UPDATE generation_jobs SET status = 'failed', error_message = $1 WHERE id = $2`,
      [err.message, jobId]
    );
    throw err;
  }
}

/**
 * Starts the BullMQ worker. Callable standalone (see the bottom of this
 * file, used by `npm run worker`) or inline from the API server process
 * (see server.js) — the latter exists because Render's free tier doesn't
 * support a separate "background worker" service type, so on free-tier
 * deploys the queue is drained in-process instead of by a dedicated worker.
 */
export function startGenerationWorker() {
  const worker = new Worker(GENERATION_QUEUE_NAME, processJob, { connection, concurrency: 3 });

  worker.on("completed", (job) => console.log(`Job ${job.id} (generation_job ${job.data.jobId}) completed.`));
  worker.on("failed", (job, err) => console.error(`Job ${job?.id} failed:`, err.message));

  console.log("Generation worker started, listening for jobs...");
  return worker;
}

const isMainModule = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMainModule) {
  startGenerationWorker();
}
