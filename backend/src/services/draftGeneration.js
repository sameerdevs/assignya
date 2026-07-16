import { completeText } from "./llmClient.js";

const TONE_LABELS = [
  "very casual and conversational",
  "casual",
  "neutral, approachable academic",
  "standard academic",
  "formal academic",
  "highly formal and technical",
  "highly formal, technical, and dense",
];

function toneLabel(toneValue) {
  const idx = Math.min(Math.max(Number(toneValue) - 1, 0), TONE_LABELS.length - 1);
  return TONE_LABELS[idx];
}

const SYSTEM_PROMPT = `You are a drafting assistant that produces a FIRST DRAFT of an academic
assignment for a student to review and edit — never a submission-ready final
document. The student will read, edit, and approve everything before export.

Write the draft in clean Markdown: use headings, paragraphs, and citations
appropriate to the requested formatting/citation style. Do not include a
title page or any meta-commentary about being an AI — just the draft content
itself, formatted per the guidelines given.`;

/**
 * Builds the generation prompt from the task brief, formatting guidelines,
 * tone value, and the user's stored style profile, then calls the LLM.
 */
export async function generateDraft({
  taskBrief,
  formattingGuidelines,
  toneValue,
  styleProfile,
  sectionInstruction,
  previousDraft,
}) {
  const styleDescription = styleProfile
    ? `Sentence length preference: ${styleProfile.sentence_length || "varied"}.
Vocabulary register: ${styleProfile.vocabulary_register || "moderate"}.
Favored connector words: ${(styleProfile.connector_words || []).join(", ") || "none specified"}.
Field of study: ${styleProfile.field_of_study || "unspecified"}.`
    : "No style profile available; use standard academic style.";

  const regenerationNote = sectionInstruction
    ? `\n\nThe student previously received this draft and asked for a revision:\n"${sectionInstruction}"\n\nPrevious draft:\n${previousDraft || "(none)"}\n\nProduce a full revised draft incorporating that feedback.`
    : "";

  const prompt = `Task brief:
${taskBrief}

Formatting / citation guidelines:
${formattingGuidelines || "None specified — use a sensible default academic structure."}

Requested tone: ${toneLabel(toneValue)} (tone level ${toneValue}/7).

Student's writing style profile (use to inform phrasing, not to fabricate facts):
${styleDescription}${regenerationNote}`;

  return completeText({ system: SYSTEM_PROMPT, prompt, maxTokens: 4000 });
}
