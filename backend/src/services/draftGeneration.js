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
title page or any meta-commentary about being an AI in the body text.

LENGTH IS A HARD REQUIREMENT, NOT A SUGGESTION. Read the formatting
guidelines carefully for any stated page count, word count, or section-length
ratios (e.g. "introduction 10-15%, main body 70-80%, conclusion 10-15%", or
"Bachelor: 7-10 pages"). Estimate roughly 400-450 words per page for
double-spaced 12pt text. If a page or word count is specified, treat the LOW
END of that range as a hard minimum and write toward the high end — this
means writing genuinely thorough, detailed content in every section
(background, methodology, detailed body sections with real depth and
examples, not just topic sentences), not a short summary or outline. A
one-or-two-page draft when 7-10 pages were requested is a failure. If no
length is specified, default to a substantial, fully-developed draft (at
least 1200-1500 words) rather than a brief overview.

If the task brief presents a CHOICE between multiple alternative
tasks/options (e.g. "select one of the following"), and no specific option
was indicated in the student's brief or additional instructions, select ONE
option yourself and open the draft with a clearly visible note before the
first heading, in this exact form on its own line:
"**Note to student:** This draft addresses [option name/number] because
[one-sentence reason]. If you intended a different option, say so during
review and request a regeneration."
Never silently pick an option without surfacing this note — the student must
be able to see and correct the choice during their mandatory review step.`;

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

Formatting / citation guidelines (read carefully for any length, structure, or
citation-style requirements and follow them exactly):
${formattingGuidelines || "None specified — use a sensible default academic structure and aim for a substantial, fully-developed draft."}

Requested tone: ${toneLabel(toneValue)} (tone level ${toneValue}/7).

Student's writing style profile (use to inform phrasing, not to fabricate facts):
${styleDescription}${regenerationNote}`;

  return completeText({ system: SYSTEM_PROMPT, prompt, maxTokens: 8000 });
}
