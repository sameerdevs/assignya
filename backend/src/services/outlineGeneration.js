import { completeText } from "./llmClient.js";

const SYSTEM_PROMPT = `You are an academic writing planner. You produce a section-by-section
OUTLINE ONLY — no prose — for a student's draft, which a separate step will
write in full. Getting the structure and word-count allocation right here is
what keeps the final document from running short or losing coherence.

Respond with ONLY a JSON object (no markdown fences, no commentary):
{
  "matchConfidence": "high" | "medium" | "low",
  "matchNotes": string,   // If the task brief presented a CHOICE between
                            // multiple alternative tasks/options (e.g. "select
                            // one of the following") and the student didn't
                            // specify which one, explain here which option you
                            // planned around and why, and set matchConfidence
                            // to "medium" or "low" so the student can catch
                            // and correct it before the full draft is written.
                            // If there was no ambiguity, briefly confirm that
                            // and use "high".
  "sections": [
    {
      "heading": string,   // e.g. "Introduction", "Root Cause Analysis" —
                            // do not include a title-page or "Table of
                            // Contents" section, those are generated
                            // separately by the export system, not part of
                            // the body.
      "level": 1 | 2,       // exactly one section (the first) must be level 1
                            // — it becomes the document title. All others
                            // are level 2 main sections. Use level 2 for
                            // every top-level body section even if you'd
                            // naturally nest some under others; the drafting
                            // step can add its own sub-headings within a
                            // section's content if needed.
      "keyPoints": [ string ], // 2-5 bullet points this section must cover
      "targetWords": number
    }
  ]
}
The "targetWords" values across all sections MUST sum to approximately the
stated word-count target — err on the side of the main body sections being
by far the largest share (per any stated section-length proportions in the
guidelines, e.g. "introduction 10-15%, main body 70-80%, conclusion 10-15%").
Do not plan a document that would come out dramatically longer than the
stated target either (e.g. 2-3x over) — completeness matters, but so does
respecting an explicit page/word limit; a student handing in 27 pages when
7-10 were asked for is as wrong as handing in 2. Plan at least 4-6 distinct
sections for any document longer than ~1500 words — a single giant section
is never an acceptable outline regardless of target length.`;

/**
 * Plans the document as a section outline before any prose is written. This
 * is the checkpoint that catches a wrong-task-selected problem (multiple
 * task options in the brief) cheaply, before spending tokens on a full
 * draft, and it's what makes the section-by-section drafting step below
 * reliably hit the target word count instead of guessing at it in one shot.
 * Runs on the cheaper planning model — outline quality doesn't need the
 * flagship model, only the actual prose does.
 */
export async function generateOutline({
  taskBrief,
  formattingGuidelines,
  formattingSpec,
  academicLevel,
  referenceSample,
  sectionInstruction,
  previousDraft,
}) {
  const revisionNote = sectionInstruction
    ? `\n\nThe student has feedback on a previous draft that this new outline should address:\n"${sectionInstruction}"\n\nPrevious draft (for context only, this outline is for a fresh draft):\n${previousDraft || "(none)"}`
    : "";

  const prompt = `Task brief:
${taskBrief}

Student's academic level: ${academicLevel || "not specified"}

Formatting guidelines (structure/proportion requirements matter most here —
font/size/spacing are handled separately by the renderer):
${formattingGuidelines || "None specified — use a sensible default academic structure."}

Target word count (hard floor, plan sections to sum to at or above this): ${formattingSpec?.target_word_count || 1800}
${referenceSample ? `\nReference sample (structural inspiration only, for section/heading patterns — do not copy its content):\n${referenceSample}\n` : ""}${revisionNote}`;

  const targetWordCount = formattingSpec?.target_word_count || 1800;
  // A document with too few sections has nowhere for headings/TOC entries
  // to come from once the first section is stripped out as the cover-page
  // title (see extractTitle in docxRenderer.js) — this is what produced a
  // headerless, TOC-less document before. Require at least this many
  // sections for anything beyond a short draft, and retry once if the model
  // comes back thinner than that instead of silently proceeding.
  const minSections = targetWordCount > 1500 ? 4 : 2;

  async function requestOutline(extraInstruction = "") {
    const raw = await completeText({
      system: SYSTEM_PROMPT,
      prompt: prompt + extraInstruction,
      maxTokens: 2000,
      tier: "planning",
    });

    // Strip markdown fences defensively even though the system prompt says
    // not to use them — models don't always comply, especially across
    // different providers.
    const cleaned = raw.replace(/```json|```/g, "");
    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error("Outline generation did not return parseable JSON.");
    }
    return JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
  }

  let parsed = await requestOutline();
  let sections = Array.isArray(parsed.sections) ? parsed.sections : [];

  if (sections.length < minSections) {
    console.warn(
      `Outline came back with only ${sections.length} section(s) for a ${targetWordCount}-word target (need at least ${minSections}) — retrying with a more explicit instruction.`
    );
    parsed = await requestOutline(
      `\n\nIMPORTANT: Your previous outline had too few sections. This document needs AT LEAST ${minSections} distinct sections (including the title section) to have a real structure with real headings — do not return one giant section.`
    );
    sections = Array.isArray(parsed.sections) ? parsed.sections : [];
  }

  if (sections.length === 0) {
    throw new Error("Outline generation returned no sections after retry.");
  }

  // Guarantee exactly one level-1 section (the title) regardless of what the
  // model produced, so the drafting/rendering steps can rely on it.
  sections.forEach((s, i) => {
    s.level = i === 0 ? 1 : 2;
    s.heading = String(s.heading || `Section ${i + 1}`).trim();
    s.keyPoints = Array.isArray(s.keyPoints) ? s.keyPoints : [];
    s.targetWords = Number.isFinite(Number(s.targetWords)) && Number(s.targetWords) > 0
      ? Number(s.targetWords)
      : Math.round(targetWordCount / sections.length);
  });

  // Normalize the word budget to the actual target rather than trusting the
  // model's arithmetic — this is the direct fix for a 3x-over-target
  // document: even if section drafting hits its per-section numbers
  // precisely, wildly-off planning here would still produce a wildly-off
  // final document. Only rescale if meaningfully off (outside 70%-130%) to
  // avoid nudging already-reasonable plans.
  const plannedTotal = sections.reduce((sum, s) => sum + s.targetWords, 0);
  if (plannedTotal > 0 && (plannedTotal > targetWordCount * 1.3 || plannedTotal < targetWordCount * 0.7)) {
    const scale = targetWordCount / plannedTotal;
    console.warn(
      `Outline's planned total (${plannedTotal} words) was off from the ${targetWordCount}-word target — rescaling section budgets by ${scale.toFixed(2)}x.`
    );
    sections.forEach((s) => {
      s.targetWords = Math.max(Math.round(s.targetWords * scale), 100);
    });
  }

  return {
    matchConfidence: ["high", "medium", "low"].includes(parsed.matchConfidence)
      ? parsed.matchConfidence
      : "high",
    matchNotes: typeof parsed.matchNotes === "string" ? parsed.matchNotes : "",
    sections,
  };
}
