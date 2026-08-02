import { sourceCitations } from "./sourceCitations.js";
import { generate, summarizeDraft } from "./generate.js";
import { validate } from "./validate.js";
import { repair } from "./repair.js";
import { humanizeDraft } from "./humanize.js";
import { renderToMarkdown } from "./render.js";
import { getAssignmentTemplate } from "./assignmentTemplates.js";

const MAX_ATTEMPTS = 3;

// Scores an attempt by how far it is from passing — fewer error-level
// failures is better, warn-level failures (currently just short sections)
// are a tiebreaker only. Used to pick the best attempt if all 3 still fail.
function scoreAttempt(failures) {
  const errors = failures.filter((f) => f.severity === "error").length;
  const warns = failures.filter((f) => f.severity === "warn").length;
  return errors * 100 + warns;
}

function summarizeFailures(failures) {
  return failures.map((f) => f.message).join(" ");
}

/**
 * Orchestrates generate -> validate -> repair (capped at MAX_ATTEMPTS total
 * attempts, including the first generate() call) -> render. Never throws
 * for validation failures alone — if every attempt still fails, the
 * best-scoring one is kept and flagged for manual review rather than
 * failing the job outright (matches the spec: "return the best attempt with
 * a flag for manual review rather than looping indefinitely").
 */
export async function runGenerationPipeline({
  jobId,
  taskBrief,
  subject,
  assignmentType,
  thesisAngle,
  academicLevel,
  toneValue,
  styleProfile,
  wordMin,
  wordMax,
  citationStyle,
  numberOfSources,
  knownSources,
  allowSearch,
  useFootnotes,
  selectedOutline,
  sectionInstruction,
  previousDraft,
  visualElements,
  tablesMax,
  chartsMax,
  language,
  // Called at each pipeline stage with (stage, percent) so the caller (the
  // worker) can persist progress for the frontend to poll — purely
  // observational, never affects control flow. Defaults to a no-op so tests
  // and other callers aren't required to pass one.
  onProgress = () => {},
}) {
  const assignmentTemplate = getAssignmentTemplate(assignmentType);

  onProgress("gathering_sources", 15);
  const { citations: sourcePool, usedSearch } = await sourceCitations({
    knownSources,
    numberOfSources,
    citationStyle,
    subject,
    taskBrief,
    jobId,
    allowSearch,
  });

  const context = {
    jobId,
    taskBrief,
    subject,
    assignmentType,
    thesisAngle,
    academicLevel,
    toneValue,
    styleProfile,
    wordMin,
    wordMax,
    sourcePool,
    useFootnotes,
    selectedOutline,
    sectionInstruction,
    previousDraft,
    visualElements,
    tablesMax,
    chartsMax,
    language,
  };

  onProgress("writing_draft", 30);
  const attempts = [];
  let draft = await generate(context);

  onProgress("checking_quality", 65);
  let result = validate(draft, { wordMin, wordMax, assignmentTemplate, citationStyle, sourcePool, selectedOutline });
  attempts.push({ attemptNumber: 1, failures: result.failures, timestamp: new Date().toISOString() });

  let best = { draft, failures: result.failures, score: scoreAttempt(result.failures) };

  let attemptNumber = 1;
  while (!result.valid && attemptNumber < MAX_ATTEMPTS) {
    attemptNumber += 1;
    const errorFailures = result.failures.filter((f) => f.severity === "error");
    console.warn(
      `[generation ${jobId || "?"}] attempt ${attemptNumber - 1} failed validation (${errorFailures.length} error(s)): ${summarizeFailures(errorFailures)} — retrying (attempt ${attemptNumber}/${MAX_ATTEMPTS}).`
    );

    onProgress("revising", Math.min(65 + attemptNumber * 8, 88));
    draft = await repair({
      draft,
      failures: errorFailures,
      sourcePool,
      wordMin,
      wordMax,
      citationStyle,
      selectedOutline,
      language,
      jobId,
    });
    result = validate(draft, { wordMin, wordMax, assignmentTemplate, citationStyle, sourcePool, selectedOutline });
    attempts.push({ attemptNumber, failures: result.failures, timestamp: new Date().toISOString() });

    const score = scoreAttempt(result.failures);
    if (score < best.score) {
      best = { draft, failures: result.failures, score };
    }
  }

  const finalValid = best.score === 0 || best.failures.every((f) => f.severity !== "error");
  const flaggedForReview = !finalValid;
  if (flaggedForReview) {
    console.warn(
      `[generation ${jobId || "?"}] exhausted ${MAX_ATTEMPTS} attempts, still failing — keeping best attempt and flagging for manual review: ${summarizeFailures(best.failures.filter((f) => f.severity === "error"))}`
    );
  }

  // A final rewrite pass aimed at AI-detection scores, not structural
  // validity — only attempted on a draft that already passed validation
  // (a still-flagged draft needs manual review, not more rewriting), and
  // never allowed to make things worse: the result is re-validated, and
  // any drift (a dropped citation, a mangled heading, a blown word count)
  // falls back to the pre-humanize draft rather than shipping a broken one.
  let finalDraft = best.draft;
  // Recorded in meta (persisted to generation_jobs.generation_meta) rather
  // than only logged — a silent fallback here is otherwise invisible to
  // anyone checking why a specific document still reads as fully
  // AI-detected, since nothing else about the document looks any
  // different from one where the pass simply never ran.
  let humanized = false;
  let humanizeSkippedReason = null;
  let humanizedSectionCount = null;
  if (finalValid) {
    onProgress("humanizing", 90);
    try {
      const humanizedDraft = await humanizeDraft({ draft: best.draft, language, jobId });
      humanizedSectionCount = { applied: humanizedDraft.appliedCount, total: humanizedDraft.totalSections };
      const humanizedResult = validate(humanizedDraft, { wordMin, wordMax, assignmentTemplate, citationStyle, sourcePool, selectedOutline });
      if (humanizedDraft.appliedCount === 0) {
        humanizeSkippedReason = "every section's rewrite was rejected (word-count drift) or failed";
        console.warn(`[generation ${jobId || "?"}] humanize pass produced no usable changes — keeping the original draft.`);
      } else if (!humanizedResult.valid) {
        humanizeSkippedReason = summarizeFailures(humanizedResult.failures.filter((f) => f.severity === "error"));
        console.warn(
          `[generation ${jobId || "?"}] humanize pass altered the draft in a way that failed validation — keeping the pre-humanize draft: ${humanizeSkippedReason}`
        );
      } else {
        finalDraft = { sections: humanizedDraft.sections, citations: humanizedDraft.citations, total_word_count: humanizedDraft.total_word_count };
        humanized = true;
        console.log(`[generation ${jobId || "?"}] humanize pass applied to ${humanizedDraft.appliedCount}/${humanizedDraft.totalSections} section(s).`);
      }
    } catch (err) {
      humanizeSkippedReason = err.message;
      console.warn(`[generation ${jobId || "?"}] humanize pass failed (non-fatal): ${err.message}`);
    }
  } else {
    humanizeSkippedReason = "draft was flagged for manual review before the humanize step was reached";
  }

  onProgress("finalizing", 95);
  const markdown = renderToMarkdown(finalDraft);

  // Best-effort — a summary failure must never fail the whole generation
  // job over a purely cosmetic dashboard label.
  let summary = null;
  try {
    summary = await summarizeDraft(finalDraft, { language, jobId });
  } catch (err) {
    console.warn(`[generation ${jobId || "?"}] summary generation failed (non-fatal): ${err.message}`);
  }

  return {
    markdown,
    summary,
    meta: {
      attempts,
      flaggedForReview,
      flagReason: flaggedForReview ? summarizeFailures(best.failures.filter((f) => f.severity === "error")) : null,
      humanized,
      humanizedSectionCount,
      humanizeSkippedReason,
      sourcePool,
      usedSearch,
    },
  };
}
