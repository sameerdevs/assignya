import { Worker } from "bullmq";
import { pathToFileURL } from "node:url";
import { connection, GENERATION_QUEUE_NAME } from "../services/queue.js";
import { pool } from "../db/pool.js";
import { runGenerationPipeline } from "../services/generation/pipeline.js";
import { extractFormattingSpec } from "../services/formattingSpecExtraction.js";
import { wordCount } from "../services/generation/generate.js";
import { commitReservation, releaseReservation } from "../services/usageLedger.js";

// Fallback when a job predates the min/max word-band override (or a caller
// only ever sent a single target) — spreads a ±15% band around whatever
// single target is available, or the extraction default if none is.
function resolveWordBand(overrides, formattingSpec) {
  if (Number.isFinite(overrides.target_word_count_min) && Number.isFinite(overrides.target_word_count_max)) {
    return { wordMin: overrides.target_word_count_min, wordMax: overrides.target_word_count_max };
  }
  const target = overrides.target_word_count || formattingSpec?.target_word_count || 1800;
  return { wordMin: Math.round(target * 0.85), wordMax: Math.round(target * 1.15) };
}

async function processJob(job) {
  const { jobId, usageEventId, sectionInstruction, previousDraft } = job.data;

  const jobRow = await pool.query("SELECT * FROM generation_jobs WHERE id = $1", [jobId]);
  const genJob = jobRow.rows[0];
  if (!genJob) {
    console.warn(`Job ${jobId} no longer exists, skipping.`);
    // The project was deleted between enqueue and pickup — nothing was
    // generated, so drop the reservation held for it.
    await releaseReservation(usageEventId).catch(() => {});
    return;
  }

  await pool.query(
    "UPDATE generation_jobs SET status = 'running', progress_stage = 'starting', progress_percent = 5 WHERE id = $1",
    [jobId]
  );

  // Persists each pipeline stage as it happens so the frontend's job-status
  // poll can show real progress instead of a single opaque "running" state.
  // Best-effort: a failed progress write should never take down the actual
  // generation, so errors here are swallowed (the worst case is a stale
  // progress bar, not a broken job).
  const onProgress = async (stage, percent) => {
    try {
      await pool.query(
        "UPDATE generation_jobs SET progress_stage = $1, progress_percent = $2 WHERE id = $3",
        [stage, percent, jobId]
      );
    } catch (err) {
      console.warn(`Failed to persist progress for job ${jobId}:`, err.message);
    }
  };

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
    // Structural fields from the Generate form's dropdowns — these steer
    // the assignment-type template and prompt (see generation/generate.js).
    const subject = overrides.subject || null;
    const assignmentType = overrides.assignment_type || null;
    const thesisAngle = overrides.thesis_angle || null;
    const numberOfSources = overrides.number_of_sources || null;
    // Defaults to true (search allowed) for jobs created before this
    // toggle existed — matches the app's prior, only behavior.
    const allowSearch = overrides.research_mode !== "instructions";
    const useFootnotes = overrides.use_footnotes === true;
    const language = overrides.language || null;
    const selectedOutline = overrides.selected_outline || null;
    // Which visual-element types (tables, charts) the student opted into on
    // the Generate form — an empty/absent array means none, never a default
    // "on" (see Generate.jsx's checkboxes and generate.js's prompt gating).
    const visualElements = Array.isArray(overrides.visual_elements) ? overrides.visual_elements : [];
    // The student's chosen caps on tables and charts, independently (see
    // Generate.jsx's "Max tables"/"Max charts" controls) — kept in
    // formattingSpec (not deleted below like visual_elements is) because
    // they're needed again at export time, when docxRenderer.js/
    // pdfRenderer.js enforce them as hard limits regardless of what the
    // model actually produced.
    const tablesMax = Number.isFinite(overrides.tables_max) ? overrides.tables_max : null;
    const chartsMax = Number.isFinite(overrides.charts_max) ? overrides.charts_max : null;

    // Extract once per job and cache — this is what turns "the guidelines
    // say Times New Roman 12pt" from prose the renderer can't see into
    // concrete font/size the renderer actually applies. Reused across
    // regenerations of the same job so we don't re-run this extraction (and
    // its cost) on every tone tweak. Explicit overrides from the Generate
    // form's structured dropdowns win over whatever extraction inferred
    // from prose guidelines — a dropdown selection is authoritative, an
    // LLM's reading of free text is a guess.
    let formattingSpec = genJob.formatting_spec;
    if (!formattingSpec) {
      const extracted = await extractFormattingSpec(genJob.formatting_guidelines, academicLevel, jobId);
      formattingSpec = { ...extracted, ...overrides };
      delete formattingSpec.academic_level; // not a formattingSpec field, handled separately above
      delete formattingSpec.selected_outline; // not a formattingSpec field, handled separately above
      delete formattingSpec.visual_elements; // not a formattingSpec field — generation-time only, see above
      formattingSpec.tables_max = tablesMax; // kept — needed again at export time
      formattingSpec.charts_max = chartsMax; // kept — needed again at export time
      await pool.query("UPDATE generation_jobs SET formatting_spec = $1 WHERE id = $2", [
        JSON.stringify(formattingSpec),
        jobId,
      ]);
    }

    const { wordMin, wordMax } = resolveWordBand(overrides, formattingSpec);

    const { markdown, meta, summary } = await runGenerationPipeline({
      jobId,
      taskBrief: genJob.task_brief,
      subject,
      assignmentType,
      thesisAngle,
      academicLevel,
      toneValue: genJob.tone_value,
      styleProfile,
      wordMin,
      wordMax,
      citationStyle: formattingSpec?.citation_style,
      numberOfSources,
      knownSources: genJob.known_sources,
      allowSearch,
      useFootnotes,
      selectedOutline,
      sectionInstruction,
      previousDraft,
      visualElements,
      tablesMax: formattingSpec?.tables_max ?? tablesMax,
      chartsMax: formattingSpec?.charts_max ?? chartsMax,
      language,
      onProgress,
    });

    await pool.query(
      "UPDATE generation_jobs SET progress_stage = 'done', progress_percent = 100 WHERE id = $1",
      [jobId]
    );

    // Settle the reservation taken at request time down to the draft's real
    // length, drawing down any purchased extra-words balance for the portion
    // that overran the monthly quota. commitReservation does that inside a
    // single locked transaction; the previous version recomputed usage here
    // and wrote the deduction separately, which both raced with concurrent
    // jobs and silently absorbed any overage the balance couldn't cover.
    await commitReservation(usageEventId, wordCount(markdown));

    // Lands in awaiting_review — never auto-advances to done. The user must
    // land on the Review/Edit screen and take an explicit export action.
    // generation_meta persists validation/repair history (see pipeline.js)
    // for later tuning and to drive the Review page's manual-review banner.
    await pool.query(
      `UPDATE generation_jobs SET status = 'awaiting_review', draft_content = $1, generation_meta = $2, summary = $3 WHERE id = $4`,
      [markdown, JSON.stringify(meta), summary, jobId]
    );
  } catch (err) {
    console.error(`Generation failed for job ${jobId}:`, err);
    // No draft was produced, so don't charge for it. Best-effort: if this
    // release fails the user is over-charged by one reservation, which is
    // the safe direction to fail compared with handing out free generations.
    await releaseReservation(usageEventId).catch((releaseErr) =>
      console.warn(`[job ${jobId}] failed to release usage reservation: ${releaseErr.message}`)
    );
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

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  startGenerationWorker();
}
