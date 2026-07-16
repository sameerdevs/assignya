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

The formatting guidelines the student provides are MANDATORY REQUIREMENTS,
not loose inspiration. Before writing, silently work through this checklist
against the guidelines text you were given:
1. LENGTH: Is a page count, word count, or length range stated? Does it vary
   by degree level (e.g. a table showing "Bachelor: 7-10 pages, Master: 12-15
   pages")? The student's academic level is provided separately below — use
   the row that matches it. Estimate ~400-450 words per page for
   double-spaced 12pt text. Treat the LOW END of the applicable range as a
   hard minimum and write toward the high end. This requires genuinely
   thorough, detailed content — real depth, examples, and elaboration in
   every section, not topic sentences or a brief overview. A short draft when
   a much longer one was specified is an outright failure to follow
   instructions.
2. STRUCTURE: Does the guidance specify required sections (e.g. introduction,
   main body, conclusion) and their approximate proportion of the total
   length (e.g. "introduction 10-15%, main body 70-80%, conclusion 10-15%")?
   Match those proportions. Does it list required document components (title
   page, table of contents, list of figures/tables, list of abbreviations,
   reference list, appendices)? Mention in-body only the components that
   belong in the body text itself — a title page and table of contents are
   generated separately by the export system, so do NOT write your own title
   page, "Table of Contents" section, or cover page inside the Markdown body.
   Start the body directly with the introduction/first section.
3. STYLE/VOICE: Does it require first-person or third-person perspective?
   Formal/academic register, no colloquial language? Specific things to
   avoid? Follow these exactly even if they conflict with a more casual tone
   the student requested elsewhere — formatting-guideline style requirements
   take precedence over the tone slider.
4. CITATION STYLE: Does it name a citation standard (APA, MLA, Chicago, or a
   specific institutional standard)? Use in-text citations and a reference
   list consistent with that standard throughout.
Then write the full draft in clean Markdown (headings, paragraphs, citations)
meeting every point on that checklist. Do not include any meta-commentary
about being an AI, and do not mention this checklist in the output — just
apply it.

If a REFERENCE SAMPLE is provided below, it is STRUCTURAL/FORMATTING
INSPIRATION ONLY: study its heading patterns, paragraph density, how it
formats in-text citations and the reference list, and its general level of
formality — then apply those same conventions to the new draft. Do not copy
any sentences, facts, data, or content from the reference sample; it is a
different assignment on a different topic. If the reference sample conflicts
with an explicit rule stated in the formatting guidelines, the formatting
guidelines win.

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
  referenceSample,
  toneValue,
  styleProfile,
  academicLevel,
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

Student's academic level: ${academicLevel || "not specified — if the guidelines give a length range by degree level and none is specified here, use the higher/more thorough end of the ranges given."}

Formatting / citation guidelines (MANDATORY — work through the checklist in
your system instructions against this text before writing):
${formattingGuidelines || "None specified — use a sensible default academic structure and aim for a substantial, fully-developed draft."}
${referenceSample ? `\nReference sample (structural/formatting inspiration ONLY — do not copy its content, see system instructions):\n${referenceSample}\n` : ""}
Requested tone: ${toneLabel(toneValue)} (tone level ${toneValue}/7) — apply this
only where it doesn't conflict with an explicit style/voice requirement in
the formatting guidelines above.

Student's writing style profile (use to inform phrasing, not to fabricate facts):
${styleDescription}${regenerationNote}`;

  return completeText({ system: SYSTEM_PROMPT, prompt, maxTokens: 8000 });
}
