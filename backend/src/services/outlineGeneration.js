import { completeText } from "./llmClient.js";
import { env } from "../config/env.js";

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
guidelines, e.g. "introduction 10-15%, main body 70-80%, conclusion 10-15%").`;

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

  const raw = await completeText({
    system: SYSTEM_PROMPT,
    prompt,
    maxTokens: 2000,
    model: env.openaiPlanningModel,
  });

  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));

  const sections = Array.isArray(parsed.sections) ? parsed.sections : [];
  if (sections.length === 0) {
    throw new Error("Outline generation returned no sections.");
  }
  // Guarantee exactly one level-1 section (the title) regardless of what the
  // model produced, so the drafting/rendering steps can rely on it.
  sections.forEach((s, i) => {
    s.level = i === 0 ? 1 : 2;
    s.heading = String(s.heading || `Section ${i + 1}`).trim();
    s.keyPoints = Array.isArray(s.keyPoints) ? s.keyPoints : [];
    s.targetWords = Number.isFinite(Number(s.targetWords)) ? Number(s.targetWords) : 300;
  });

  return {
    matchConfidence: ["high", "medium", "low"].includes(parsed.matchConfidence)
      ? parsed.matchConfidence
      : "high",
    matchNotes: typeof parsed.matchNotes === "string" ? parsed.matchNotes : "",
    sections,
  };
}
