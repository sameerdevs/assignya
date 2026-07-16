import { Worker } from "bullmq";
import { connection, GENERATION_QUEUE_NAME } from "../services/queue.js";
import { pool } from "../db/pool.js";
import { generateDraft } from "../services/draftGeneration.js";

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

    const draftMarkdown = await generateDraft({
      taskBrief: genJob.task_brief,
      formattingGuidelines: genJob.formatting_guidelines,
      toneValue: genJob.tone_value,
      styleProfile,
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

const worker = new Worker(GENERATION_QUEUE_NAME, processJob, { connection, concurrency: 3 });

worker.on("completed", (job) => console.log(`Job ${job.id} (generation_job ${job.data.jobId}) completed.`));
worker.on("failed", (job, err) => console.error(`Job ${job?.id} failed:`, err.message));

console.log("Generation worker started, listening for jobs...");
