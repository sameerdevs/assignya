import { Worker } from "bullmq";
import { pathToFileURL } from "node:url";
import { connection, HUMANIZE_QUEUE_NAME } from "../services/queue.js";
import { pool } from "../db/pool.js";
import { humanizeMarkdownDraft } from "../services/humanizerApi.js";
import { recordUsage } from "../services/usageLedger.js";
import { wordCount } from "../services/generation/generate.js";

// Mirrors generationWorker.js's shape: a job row moves into a transient
// status ("humanizing" here, "running" there) while progress_stage/
// progress_percent are updated in place, then lands back somewhere the
// Review page already knows how to render — "awaiting_review" either way,
// so the existing Export card (with its docx/pdf format dropdown) is what
// the student sees the moment this finishes, no new UI needed for that part.
async function processJob(job) {
  const { jobId } = job.data;

  const jobRow = await pool.query("SELECT * FROM generation_jobs WHERE id = $1", [jobId]);
  const genJob = jobRow.rows[0];
  if (!genJob) {
    console.warn(`Job ${jobId} no longer exists, skipping humanize.`);
    return;
  }

  const onProgress = async (stage, percent) => {
    try {
      await pool.query(
        "UPDATE generation_jobs SET progress_stage = $1, progress_percent = $2 WHERE id = $3",
        [stage, percent, jobId]
      );
    } catch (err) {
      console.warn(`Failed to persist humanize progress for job ${jobId}:`, err.message);
    }
  };

  try {
    await onProgress("submitting", 10);

    const humanized = await humanizeMarkdownDraft(genJob.draft_content, (done, total) => {
      // Spreads section completions across the 15-85% range, leaving room
      // for the "submitting" (10%) and "finalizing" (95%) bookends below.
      const pct = total > 0 ? 15 + Math.round((done / total) * 70) : 85;
      onProgress("processing", pct);
    });

    await onProgress("finalizing", 95);

    // A humanize pass is one paid third-party request per section over the
    // whole document, and was previously charged nothing at all — only the
    // final draft's length counted toward usage, and this rewrites in place
    // without changing it much. Charged after the fact rather than reserved
    // up front because the route already refused the request if the account
    // was out of words, and a partial pass still cost real money.
    await recordUsage({
      userId: genJob.user_id,
      jobId,
      action: "humanize",
      words: wordCount(humanized || ""),
    }).catch((err) => console.warn(`[job ${jobId}] failed to record humanize usage: ${err.message}`));

    await pool.query(
      `UPDATE generation_jobs
       SET draft_content = $1, humanized = true, status = 'awaiting_review',
           progress_stage = 'done', progress_percent = 100
       WHERE id = $2`,
      [humanized, jobId]
    );
  } catch (err) {
    console.error(`Humanize failed for job ${jobId}:`, err);
    // Reverts to the same awaiting_review screen the student was already on
    // — the original draft is untouched, so nothing is lost — but flags the
    // failure via progress_stage='failed' so the status page can tell this
    // apart from a genuinely completed humanize pass and show an error
    // instead of silently treating it as success.
    await pool.query(
      `UPDATE generation_jobs
       SET status = 'awaiting_review', progress_stage = 'failed', progress_percent = 0, error_message = $1
       WHERE id = $2`,
      [err.message, jobId]
    );
    throw err;
  }
}

export function startHumanizeWorker() {
  const worker = new Worker(HUMANIZE_QUEUE_NAME, processJob, { connection, concurrency: 3 });

  worker.on("completed", (job) => console.log(`Job ${job.id} (humanize, generation_job ${job.data.jobId}) completed.`));
  worker.on("failed", (job, err) => console.error(`Humanize job ${job?.id} failed:`, err.message));

  console.log("Humanize worker started, listening for jobs...");
  return worker;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  startHumanizeWorker();
}
