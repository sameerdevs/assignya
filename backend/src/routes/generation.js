import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { generationQueue } from "../services/queue.js";
import { generateOutlineOptions } from "../services/generation/outlineOptions.js";
import { summarizeDraft } from "../services/generation/generate.js";
import { getWordUsage, hasWordsRemaining } from "../services/wordUsage.js";
import { getPlan } from "../config/plans.js";

export const generationRouter = Router();
generationRouter.use(requireAuth);

const ALLOWED_OUTPUT_FORMATS = new Set(["docx", "pdf"]);
const ALLOWED_VISUAL_ELEMENTS = new Set(["tables", "charts"]);
const TASK_BRIEF_MIN = 100;
// No real ceiling on how long a task description can be — students should
// be able to paste as much brief/context as they have. This is a technical
// safety net only (against an accidental multi-megabyte paste), not a
// content limit; it's far past anything a genuine task brief would hit.
const TASK_BRIEF_MAX = 20000;
// Matches Generate.jsx's MAX_CUSTOM_WORDS — the actual abuse control against
// an absurd request (e.g. someone typing 10,000 pages) has to live here,
// server-side, since the frontend's own cap is trivially bypassable via a
// direct API call. Long-term this should be superseded by a real
// package/word-balance limit, but until that exists this is the backstop.
const MAX_TARGET_WORD_COUNT = 24000;
const NUMBER_OF_SOURCES_OPTIONS = new Set(["0", "3", "5", "8+"]);
const KNOWN_SOURCES_MAX = 5000;
// Matches Generate.jsx's language dropdown — validated here too since this
// value goes straight into the drafting prompt (see generate.js), not just
// display copy.
const ALLOWED_LANGUAGES = new Set([
  "English", "Spanish", "French", "German", "Portuguese", "Italian",
  "Arabic", "Hindi", "Urdu", "Chinese (Simplified)", "Chinese (Traditional)",
  "Japanese", "Korean", "Russian", "Turkish", "Vietnamese", "Indonesian",
  "Thai", "Polish", "Dutch", "Swedish", "Greek", "Hebrew", "Bengali",
  "Persian", "Ukrainian", "Romanian", "Filipino",
]);

// List jobs for the dashboard.
generationRouter.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, title, subject, task_brief, formatting_guidelines, output_format, tone_value,
              status, reviewed_at, output_file_url, error_message, created_at, completed_at, summary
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
    const job = result.rows[0];
    if (!job) return res.status(404).json({ error: "Job not found." });

    // Jobs generated before one-line summaries shipped (or where that call
    // failed at generation time) have no summary — the Review page would
    // otherwise fall back to a raw, truncated task-brief snippet. Backfill
    // it lazily on first view instead. Best-effort: never blocks the
    // response, and only runs once a draft actually exists to summarize.
    if (!job.summary?.trim() && job.draft_content?.trim()) {
      try {
        const summary = await summarizeDraft(job.draft_content, { jobId: job.id });
        if (summary) {
          await pool.query("UPDATE generation_jobs SET summary = $1 WHERE id = $2", [summary, job.id]);
          job.summary = summary;
        }
      } catch (err) {
        console.warn(`[job ${job.id}] lazy summary backfill failed (non-fatal): ${err.message}`);
      }
    }

    res.json({ job });
  } catch (err) {
    next(err);
  }
});

// Generates 3 outline options for the student to pick between before any
// full prose is written — no job is created here, this is a cheap planning
// call the Generate page calls directly from the form.
generationRouter.post("/outline-options", async (req, res, next) => {
  try {
    const {
      taskBrief,
      subject,
      assignmentType,
      thesisAngle,
      academicLevel,
      targetWordCountMin,
      targetWordCountMax,
      language,
    } = req.body;

    const trimmedBrief = (taskBrief || "").trim();
    if (trimmedBrief.length < TASK_BRIEF_MIN || trimmedBrief.length > TASK_BRIEF_MAX) {
      return res.status(400).json({
        error: `Task description must be between ${TASK_BRIEF_MIN} and ${TASK_BRIEF_MAX} characters.`,
      });
    }

    const wordMin = Number.isFinite(Number(targetWordCountMin)) && Number(targetWordCountMin) > 0
      ? Math.min(Number(targetWordCountMin), MAX_TARGET_WORD_COUNT)
      : 1500;
    const wordMax = Number.isFinite(Number(targetWordCountMax)) && Number(targetWordCountMax) >= wordMin
      ? Math.min(Number(targetWordCountMax), MAX_TARGET_WORD_COUNT)
      : Math.round(wordMin * 1.3);

    const { outlines, recommendedIndex, recommendedReason } = await generateOutlineOptions({
      taskBrief: trimmedBrief,
      subject: subject?.trim() || null,
      assignmentType: assignmentType?.trim() || null,
      thesisAngle: thesisAngle?.trim() || null,
      academicLevel: academicLevel?.trim() || null,
      wordMin,
      wordMax,
      language: ALLOWED_LANGUAGES.has(language) ? language : "English",
    });

    res.json({ outlines, recommendedIndex, recommendedReason });
  } catch (err) {
    next(err);
  }
});

// Create + enqueue a new generation job. The task description is a bounded
// free-text field (100-1500 chars) — structure (subject, assignment type,
// length, formatting) comes from dropdowns instead of a PDF/docx upload, so
// the model isn't left to reconcile unstructured document text against
// prose guidelines.
generationRouter.post("/", async (req, res, next) => {
  try {
    // TEMPORARILY DISABLED for testing (owner request, 2026-08-03) — remove
    // this early-return block to restore the word-package gate. Currently
    // nobody on the deployed site is blocked from generating, regardless of
    // plan/usage.
    const usage = await getWordUsage(req.userId);
    // if (!hasWordsRemaining(usage)) {
    //   return res.status(402).json({
    //     error:
    //       usage?.wordLimit == null
    //         ? "No word plan is active on your account yet. Contact us to get a package assigned before generating drafts."
    //         : "You've used all the words in your current plan for this month.",
    //     usage,
    //   });
    // }

    const {
      title,
      taskBrief,
      formattingGuidelines,
      outputFormat,
      toneValue,
      subject,
      assignmentType,
      thesisAngle,
      researchMode,
      numberOfSources,
      knownSources,
      useFootnotes,
      selectedOutline,
      targetWordCount,
      targetWordCountMin,
      targetWordCountMax,
      citationStyle,
      academicLevel,
      fontFamily,
      fontSizePt,
      headingFontSizePt,
      lineSpacing,
      paragraphSpacingPt,
      marginInches,
      alignment,
      pageNumbers,
      visualElements,
      tablesMax,
      chartsMax,
      studentId,
      courseName,
      courseCode,
      instructorName,
      institutionName,
      department,
      language,
    } = req.body;
    const format = outputFormat || "docx";

    if (!ALLOWED_OUTPUT_FORMATS.has(format)) {
      return res.status(400).json({ error: "outputFormat must be 'docx' or 'pdf'." });
    }

    const trimmedTitle = (title || "").trim();
    if (!trimmedTitle) {
      return res.status(400).json({ error: "Project name is required." });
    }

    const trimmedBrief = (taskBrief || "").trim();
    if (trimmedBrief.length < TASK_BRIEF_MIN || trimmedBrief.length > TASK_BRIEF_MAX) {
      return res.status(400).json({
        error: `Task description must be between ${TASK_BRIEF_MIN} and ${TASK_BRIEF_MAX} characters.`,
      });
    }

    const trimmedKnownSources = (knownSources || "").trim().slice(0, KNOWN_SOURCES_MAX) || null;

    const tone = Number.isFinite(Number(toneValue)) ? Number(toneValue) : 4;

    // Explicit, authoritative overrides from the Generate form's structured
    // fields (as opposed to values the LLM has to infer from prose
    // guidelines). These win over whatever formattingSpecExtraction.js
    // would otherwise guess — see generationWorker.js, where they're
    // merged in after extraction.
    const manualOverrides = {};
    // Prefer an explicit min/max band (matches the length dropdown's
    // page-range semantics — see Generate.jsx) over a single midpoint value.
    if (
      Number.isFinite(Number(targetWordCountMin)) &&
      Number.isFinite(Number(targetWordCountMax)) &&
      Number(targetWordCountMin) > 0 &&
      Number(targetWordCountMax) >= Number(targetWordCountMin)
    ) {
      manualOverrides.target_word_count_min = Math.min(Number(targetWordCountMin), MAX_TARGET_WORD_COUNT);
      manualOverrides.target_word_count_max = Math.min(Number(targetWordCountMax), MAX_TARGET_WORD_COUNT);
      // Also set the single-value field for the Review page's "Detected
      // Formatting" panel, which only knows about formattingSpec.target_word_count
      // (a display-only concept, separate from the min/max band the
      // generation pipeline actually validates against).
      manualOverrides.target_word_count = Math.round(
        (manualOverrides.target_word_count_min + manualOverrides.target_word_count_max) / 2
      );
    } else if (Number.isFinite(Number(targetWordCount)) && Number(targetWordCount) > 0) {
      manualOverrides.target_word_count = Math.min(Number(targetWordCount), MAX_TARGET_WORD_COUNT);
    }
    if (citationStyle?.trim()) manualOverrides.citation_style = citationStyle.trim();
    if (fontFamily?.trim()) manualOverrides.font_family = fontFamily.trim();
    if (Number.isFinite(Number(fontSizePt)) && Number(fontSizePt) > 0) {
      manualOverrides.font_size_pt = Number(fontSizePt);
    }
    if (Number.isFinite(Number(headingFontSizePt)) && Number(headingFontSizePt) > 0) {
      manualOverrides.heading_font_size_pt = Number(headingFontSizePt);
    }
    if (["single", "1.5", "double"].includes(lineSpacing)) manualOverrides.line_spacing = lineSpacing;
    if (Number.isFinite(Number(paragraphSpacingPt)) && Number(paragraphSpacingPt) >= 0) {
      manualOverrides.paragraph_spacing_pt = Number(paragraphSpacingPt);
    }
    if (Number.isFinite(Number(marginInches)) && Number(marginInches) > 0) {
      manualOverrides.margin_inches = Number(marginInches);
    }
    if (["left", "center", "right", "justify"].includes(alignment)) {
      manualOverrides.alignment = alignment;
    }
    if (pageNumbers === true || pageNumbers === false) {
      manualOverrides.page_numbers = pageNumbers;
    }
    // Not formattingSpec fields — used directly by the outline/draft steps
    // to steer document structure and vocabulary (see generationWorker.js).
    if (academicLevel?.trim()) manualOverrides.academic_level = academicLevel.trim();
    if (ALLOWED_LANGUAGES.has(language) && language !== "English") manualOverrides.language = language;
    if (subject?.trim()) manualOverrides.subject = subject.trim();
    if (assignmentType?.trim()) manualOverrides.assignment_type = assignmentType.trim();
    if (thesisAngle?.trim()) manualOverrides.thesis_angle = thesisAngle.trim();
    if (researchMode === "instructions" || researchMode === "search") {
      manualOverrides.research_mode = researchMode;
    }
    if (useFootnotes === true) manualOverrides.use_footnotes = true;
    // Controls citation *formatting density* only — there is no retrieval
    // step, so this is never treated as a request for real, verified
    // sources (the form surfaces that caveat directly to the student).
    if (NUMBER_OF_SOURCES_OPTIONS.has(numberOfSources)) {
      manualOverrides.number_of_sources = numberOfSources;
    } else if (citationStyle?.trim()) {
      // A citation style was chosen but the source count was left on "Let
      // AI determine" — that must not silently mean zero sources (and
      // therefore no References section), so it falls back to a sensible
      // default instead of being dropped.
      manualOverrides.number_of_sources = "3";
    }
    // The outline the student picked on the Generate page, if any — locks
    // generate.js's structure to it instead of a generic assignment-type
    // scaffold (see generation/generate.js's outlineInstruction()).
    if (selectedOutline && Array.isArray(selectedOutline.sections) && selectedOutline.sections.length > 0) {
      manualOverrides.selected_outline = selectedOutline;
    }
    // Which visual-element types the student opted into via the Generate
    // form's checkboxes — strictly opt-in, an empty/missing array means the
    // draft stays plain prose (see generate.js's visualElementsInstruction).
    if (Array.isArray(visualElements)) {
      const filtered = visualElements.filter((v) => ALLOWED_VISUAL_ELEMENTS.has(v));
      if (filtered.length > 0) {
        manualOverrides.visual_elements = filtered;
        // Bounded 0-10 regardless of what's sent — the UI only offers 0-5,
        // this is just a floor/ceiling against a direct API call trying to
        // set something absurd. Each type's cap only applies if that type
        // was actually checked; an unchecked type's cap is left unset
        // (interpreted as 0 by sanitizeVisualBlocks) so it can't sneak
        // charts in via chartsMax alone without "charts" in the array.
        if (filtered.includes("tables")) {
          const requestedTablesMax = Number(tablesMax);
          manualOverrides.tables_max = Number.isFinite(requestedTablesMax)
            ? Math.min(Math.max(Math.round(requestedTablesMax), 0), 10)
            : 3;
        }
        if (filtered.includes("charts")) {
          const requestedChartsMax = Number(chartsMax);
          manualOverrides.charts_max = Number.isFinite(requestedChartsMax)
            ? Math.min(Math.max(Math.round(requestedChartsMax), 0), 10)
            : 3;
        }
      }
    }

    // Plan's chart cap (see config/plans.js — 0 for Free, 3 for Starter,
    // unlimited for Pro/Max) wins over whatever the form requested. A plan
    // with no charts at all drops "charts" from visual_elements entirely
    // rather than leaving a 0-cap entry, since generate.js treats an absent
    // type as "don't attempt this at all" while a present-but-zero cap could
    // still read as "the student wants charts, just capped."
    const plan = getPlan(usage?.planId);
    if (manualOverrides.visual_elements?.includes("charts")) {
      if (plan.features.chartsMax === 0) {
        manualOverrides.visual_elements = manualOverrides.visual_elements.filter((v) => v !== "charts");
        if (manualOverrides.visual_elements.length === 0) delete manualOverrides.visual_elements;
        delete manualOverrides.charts_max;
      } else if (plan.features.chartsMax != null) {
        manualOverrides.charts_max = Math.min(manualOverrides.charts_max, plan.features.chartsMax);
      }
    }

    // Cover-page identity fields — pure pass-through, never inferred by the
    // AI, just printed on the cover page as the student typed them (see
    // buildCoverPage in docxRenderer.js / renderPdfDirect in pdfRenderer.js).
    const IDENTITY_FIELD_MAX = 200;
    if (studentId?.trim()) manualOverrides.student_id = studentId.trim().slice(0, IDENTITY_FIELD_MAX);
    if (courseName?.trim()) manualOverrides.course_name = courseName.trim().slice(0, IDENTITY_FIELD_MAX);
    if (courseCode?.trim()) manualOverrides.course_code = courseCode.trim().slice(0, IDENTITY_FIELD_MAX);
    if (instructorName?.trim()) manualOverrides.instructor_name = instructorName.trim().slice(0, IDENTITY_FIELD_MAX);
    if (institutionName?.trim()) manualOverrides.institution_name = institutionName.trim().slice(0, IDENTITY_FIELD_MAX);
    if (department?.trim()) manualOverrides.department = department.trim().slice(0, IDENTITY_FIELD_MAX);

    const result = await pool.query(
      `INSERT INTO generation_jobs
         (user_id, title, subject, task_brief, formatting_guidelines, known_sources, output_format, tone_value, manual_overrides, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued')
       RETURNING *`,
      [
        req.userId,
        trimmedTitle,
        subject?.trim() || null,
        trimmedBrief,
        formattingGuidelines?.trim() || null,
        trimmedKnownSources,
        format,
        tone,
        JSON.stringify(manualOverrides),
      ]
    );
    const job = result.rows[0];

    // Pro/Max's "priority generation queue" perk: BullMQ processes lower
    // priority numbers first, and jobs with no priority set sort after any
    // that have one — so this is the entire mechanism, no separate queue.
    await generationQueue.add(
      "generate-draft",
      { jobId: job.id },
      plan.features.priorityGeneration ? { priority: 1 } : {}
    );

    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
});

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

generationRouter.delete("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      "DELETE FROM generation_jobs WHERE id = $1 AND user_id = $2 RETURNING id",
      [req.params.id, req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Job not found." });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
