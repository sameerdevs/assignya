import { completeText } from "./llmClient.js";
import { generateOutline } from "./outlineGeneration.js";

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

const SECTION_SYSTEM_PROMPT = `You write ONE section of an academic draft at a time — a separate step already
planned the full outline, and a separate step will assemble everything into
the final document. The student will read, edit, and approve everything
before export, so this is a first-draft section, not submission-ready text.

Write ONLY the body content for the requested section — no heading (that's
added separately), no meta-commentary about being an AI, no mention of the
outline or other sections. Match the citation style, tone, and formality
given below throughout. Write genuinely thorough, detailed content — real
depth, examples, and elaboration, not topic sentences — to actually reach
the target word count for this section; a short section is a failure to
follow instructions. Equally, do not dramatically overshoot the target
(more than ~50% over) — the target was calculated to keep the whole
document within the guidelines' stated length, and one bloated section
throws that off for the entire document. Follow the formatting guidelines'
content/structure requirements exactly, but do not describe or mention
font, margins, or spacing — those are applied automatically by the
renderer.`;

/**
 * Drafts one section, given the full outline for context (so it knows what
 * comes before/after) and a short running summary of what's already been
 * written (so transitions stay coherent without re-sending full prior
 * sections on every call, which would balloon prompt size on long
 * documents).
 *
 * GPT-5.5 (and other reasoning-capable models) spend part of maxTokens on
 * hidden reasoning tokens before producing visible output — a tight budget
 * can be entirely consumed by reasoning, returning EMPTY text with no
 * error. reasoningEffort: "low" minimizes that for what is a
 * straightforward drafting task, not a reasoning-heavy one, and the token
 * budget here is generous specifically to leave headroom for it. If a
 * section still comes back empty, retry once with an even lower effort
 * level and a bigger budget rather than silently leaving a gap in the
 * document.
 */
async function draftSection({
  section,
  outline,
  formattingSpec,
  toneValue,
  styleProfile,
  referenceSample,
  runningSummary,
}) {
  const styleDescription = styleProfile
    ? `Sentence length preference: ${styleProfile.sentence_length || "varied"}. Vocabulary register: ${styleProfile.vocabulary_register || "moderate"}. Favored connector words: ${(styleProfile.connector_words || []).join(", ") || "none specified"}.`
    : "No style profile available; use standard academic style.";

  const prompt = `Full outline (for context, so transitions make sense): ${outline.sections.map((s) => s.heading).join(" → ")}

What's already been written so far: ${runningSummary || "(nothing yet — this is the opening section)"}

Now write the section "${section.heading}".
Key points to cover: ${section.keyPoints.join("; ") || "(use your judgment based on the section heading and outline)"}
Target length: ~${section.targetWords} words (hard floor, write at or past it).

Citation style: ${formattingSpec?.citation_style || "APA"}
Tone: ${toneLabel(toneValue)} (tone level ${toneValue}/7) — apply only where it doesn't conflict with the formatting guidelines' style requirements.
Student's writing style profile (inform phrasing, never fabricate facts): ${styleDescription}
${referenceSample ? `\nReference sample (structural/formatting inspiration ONLY, do not copy content):\n${referenceSample}\n` : ""}`;

  const baseMaxTokens = Math.min(Math.max(Math.ceil(section.targetWords * 4), 1500), 8000);

  let content = await completeText({
    system: SECTION_SYSTEM_PROMPT,
    prompt,
    maxTokens: baseMaxTokens,
    reasoningEffort: "low",
  });

  if (!content.trim()) {
    console.warn(
      `Section "${section.heading}" came back empty (likely reasoning tokens consumed the budget) — retrying with minimal reasoning effort and a larger budget.`
    );
    content = await completeText({
      system: SECTION_SYSTEM_PROMPT,
      prompt,
      maxTokens: Math.min(baseMaxTokens * 2, 12000),
      reasoningEffort: "minimal",
    });
  }

  // Verify-and-repair rather than trust the first pass: LLMs are unreliable
  // at hitting an exact word count from instruction alone even when nothing
  // is broken. If this section came in well under its budget (but wasn't
  // empty — that case is handled above), regenerate it once with the exact
  // shortfall called out explicitly, which is a much stronger signal than
  // the original "~N words" target.
  const actualWords = wordCount(content);
  if (actualWords > 0 && actualWords < section.targetWords * 0.7) {
    const shortfall = section.targetWords - actualWords;
    console.warn(
      `Section "${section.heading}" is ${actualWords} words, ${shortfall} short of its ~${section.targetWords}-word target — regenerating with the shortfall called out explicitly.`
    );
    const repairPrompt = `${prompt}\n\nA previous attempt at this section only produced ${actualWords} words:\n"""${content.trim()}"""\nThat is ${shortfall} words short of the ~${section.targetWords}-word target. Write a full replacement for this section — not a continuation — that is substantially longer, with real additional depth and detail, reaching the target.`;
    const repaired = await completeText({
      system: SECTION_SYSTEM_PROMPT,
      prompt: repairPrompt,
      maxTokens: Math.min(baseMaxTokens * 2, 12000),
      reasoningEffort: "low",
    });
    if (repaired.trim() && wordCount(repaired) > actualWords) {
      content = repaired;
    }
  }

  return content;
}

const CONTINUATION_SYSTEM_PROMPT = `You are continuing an academic draft that came in short of its required
minimum word count even after section-by-section drafting. Continue the SAME
draft seamlessly — add more depth, examples, and detail to existing sections.
Do not repeat content already present, do not restart from the introduction,
and do not add a conclusion if one already exists unless you are extending
it. Output ONLY the additional Markdown content to append — no commentary.`;

const MARKDOWN_HEADING_PREFIX = { 1: "#", 2: "##" };

/**
 * Orchestrates the full drafting pipeline: outline (cheap model, catches
 * structural/ambiguity problems before any prose is written) -> one drafting
 * call per section (main model, running summary for coherence) -> assembled
 * into the Markdown shape the renderer expects (first section as H1 title,
 * rest as H2) -> a final word-count safety net in case sections still came
 * in short collectively.
 *
 * Public signature is unchanged from the old single-call implementation, so
 * callers (generationWorker.js) don't need to change.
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
  const outline = await generateOutline({
    taskBrief,
    formattingGuidelines,
    formattingSpec,
    academicLevel,
    referenceSample,
    sectionInstruction,
    previousDraft,
  });

  const draftedSections = [];
  let runningSummary = "";

  for (const section of outline.sections) {
    const content = await draftSection({
      section,
      outline,
      formattingSpec,
      toneValue,
      styleProfile,
      referenceSample,
      runningSummary,
    });
    draftedSections.push({ ...section, content: content.trim() });
    runningSummary += `\n${section.heading}: ${content.trim().slice(0, 250)}...`;
  }

  const ambiguityNote =
    outline.matchConfidence !== "high" && outline.matchNotes
      ? `**Note to student:** ${outline.matchNotes} If you intended something different, say so during review and request a regeneration.\n\n`
      : "";

  let draft =
    ambiguityNote +
    draftedSections
      .map((s) => `${MARKDOWN_HEADING_PREFIX[s.level] || "##"} ${s.heading}\n\n${s.content}`)
      .join("\n\n");

  // Safety net: verify the assembled length rather than trusting per-section
  // compliance alone. Tops up with continuation passes (capped at 2) if the
  // sections still collectively fell short of the target.
  const targetWordCount = formattingSpec?.target_word_count || 1800;
  const MAX_TOPUP_PASSES = 2;
  for (let pass = 0; pass < MAX_TOPUP_PASSES; pass++) {
    const currentWords = wordCount(draft);
    if (currentWords >= targetWordCount) break;

    const wordsNeeded = targetWordCount - currentWords;
    console.log(
      `Assembled draft is ${currentWords} words, ${wordsNeeded} short of the ${targetWordCount}-word minimum — requesting a continuation (pass ${pass + 1}/${MAX_TOPUP_PASSES}).`
    );

    const continuation = await completeText({
      system: CONTINUATION_SYSTEM_PROMPT,
      prompt: `The draft needs at least ${wordsNeeded} more words to reach its ${targetWordCount}-word minimum.\n\nDraft so far:\n${draft}`,
      maxTokens: Math.min(Math.max(wordsNeeded * 4, 2000), 8000),
      reasoningEffort: "low",
    });

    if (!continuation.trim()) break;
    draft = `${draft}\n\n${continuation.trim()}`;
  }

  return draft;
}
