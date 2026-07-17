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

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const SYSTEM_PROMPT = `You are a drafting assistant that produces a FIRST DRAFT of an academic
assignment for a student to review and edit — never a submission-ready final
document. The student will read, edit, and approve everything before export.

The formatting guidelines the student provides are MANDATORY REQUIREMENTS,
not loose inspiration. Before writing, silently work through this checklist
against the guidelines text and the formatting spec you were given:
1. LENGTH: You are given an exact MINIMUM WORD COUNT below, already computed
   from the guidelines' page/word requirement. Treat it as a hard floor, not
   a target to approach — write PAST it. This requires genuinely thorough,
   detailed content — real depth, examples, and elaboration in every
   section, not topic sentences or a brief overview. A draft that comes in
   under the stated minimum is an outright failure to follow instructions,
   worse than a draft that runs slightly long.
2. STRUCTURE: Does the guidance specify required sections (e.g. introduction,
   main body, conclusion) and their approximate proportion of the total
   length (e.g. "introduction 10-15%, main body 70-80%, conclusion 10-15%")?
   Match those proportions — this means the main body should be by far the
   longest part of a long document, with real subsections, not a handful of
   short paragraphs. Does it list required document components (title page,
   table of contents, list of figures/tables, list of abbreviations,
   reference list, appendices)? Mention in-body only the components that
   belong in the body text itself — a title page and table of contents are
   generated separately by the export system using a formatting spec you are
   not responsible for, so do NOT write your own title page, "Table of
   Contents" section, or cover page inside the Markdown body, and do not
   mention font, margins, or spacing in the body text either — those are
   applied automatically by the renderer, not something you need to describe
   or worry about. Start the body directly with the introduction/first
   section.
3. STYLE/VOICE: Does it require first-person or third-person perspective?
   Formal/academic register, no colloquial language? Specific things to
   avoid? Follow these exactly even if they conflict with a more casual tone
   the student requested elsewhere — formatting-guideline style requirements
   take precedence over the tone slider.
4. CITATION STYLE: Follow the citation standard given below throughout, both
   in-text and in a full reference list at the end of the body.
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

const CONTINUATION_SYSTEM_PROMPT = `You are continuing an academic draft that came in short of its required
minimum word count. You will be given the draft so far and how many more
words it needs. Continue the SAME draft seamlessly — add more depth,
examples, and detail to existing sections and/or add new appropriately-
scoped subsections, matching the existing tone, structure, and citation
style exactly. Do not repeat content already present, do not restart from
the introduction, and do not add a conclusion if one already exists unless
you are extending it. Output ONLY the additional Markdown content to append
— no commentary, no repetition of the existing draft.`;

/**
 * Builds the generation prompt from the task brief, formatting guidelines,
 * tone value, the user's stored style profile, and a structured formatting
 * spec (font/size/spacing/citation style/target word count — extracted
 * separately since Markdown can't carry that metadata to the renderer).
 * Then verifies the actual output length and tops it up with a follow-up
 * call if the model still undershot the target, rather than trusting prompt
 * compliance alone.
 */
export async function generateDraft({
  taskBrief,
  formattingGuidelines,
  referenceSample,
  toneValue,
  styleProfile,
  academicLevel,
  formattingSpec,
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

  const targetWordCount = formattingSpec?.target_word_count || 1800;
  const citationStyle = formattingSpec?.citation_style || "APA";

  const prompt = `Task brief:
${taskBrief}

Student's academic level: ${academicLevel || "not specified"}

MINIMUM WORD COUNT (hard floor, write past it): ${targetWordCount} words

Citation style to use throughout: ${citationStyle}

Formatting / citation guidelines, for content/structure requirements only —
font, size, spacing, and margins are handled separately by the renderer, do
not restate or describe them in the draft body:
${formattingGuidelines || "None specified — use a sensible default academic structure."}
${referenceSample ? `\nReference sample (structural/formatting inspiration ONLY — do not copy its content, see system instructions):\n${referenceSample}\n` : ""}
Requested tone: ${toneLabel(toneValue)} (tone level ${toneValue}/7) — apply this
only where it doesn't conflict with an explicit style/voice requirement in
the formatting guidelines above.

Student's writing style profile (use to inform phrasing, not to fabricate facts):
${styleDescription}${regenerationNote}`;

  let draft = await completeText({ system: SYSTEM_PROMPT, prompt, maxTokens: 16000 });

  // Verify length rather than trusting prompt compliance alone. Top up with
  // continuation calls (capped at 2 extra passes to bound latency/cost) if
  // the model still undershot the hard floor.
  const MAX_TOPUP_PASSES = 2;
  for (let pass = 0; pass < MAX_TOPUP_PASSES; pass++) {
    const currentWords = wordCount(draft);
    if (currentWords >= targetWordCount) break;

    const wordsNeeded = targetWordCount - currentWords;
    console.log(
      `Draft is ${currentWords} words, ${wordsNeeded} short of the ${targetWordCount}-word minimum — requesting a continuation (pass ${pass + 1}/${MAX_TOPUP_PASSES}).`
    );

    const continuation = await completeText({
      system: CONTINUATION_SYSTEM_PROMPT,
      prompt: `The draft needs at least ${wordsNeeded} more words to reach its ${targetWordCount}-word minimum.\n\nDraft so far:\n${draft}`,
      maxTokens: 8000,
    });

    if (!continuation.trim()) break; // model returned nothing — stop rather than loop
    draft = `${draft}\n\n${continuation.trim()}`;
  }

  return draft;
}
