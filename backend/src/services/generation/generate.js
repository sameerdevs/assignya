import { completeText } from "../llmClient.js";
import { toOpenAISchema, toGeminiSchema } from "./schema.js";
import { getAssignmentTemplate } from "./assignmentTemplates.js";
import { env } from "../../config/env.js";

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

export function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function providerSchema() {
  return env.llmProvider === "gemini" ? toGeminiSchema() : toOpenAISchema();
}

export function styleDescription(styleProfile) {
  if (!styleProfile) return "No style profile available; use standard academic style.";
  return `Sentence length preference: ${styleProfile.sentence_length || "varied"}. Vocabulary register: ${styleProfile.vocabulary_register || "moderate"}. Writing tone: ${styleProfile.writing_tone || "balanced"}. Argument structure: ${styleProfile.argument_structure || "point-by-point"}. Favored connector words: ${(styleProfile.connector_words || []).join(", ") || "none specified"}.`;
}

function formatOutline(selectedOutline) {
  return selectedOutline.sections
    .map((s) => {
      const sub = (s.subsections || []).map((sub) => `   ${sub.number} ${sub.heading}`).join("\n");
      return `${s.number} ${s.heading}${s.description ? ` — ${s.description}` : ""}${sub ? `\n${sub}` : ""}`;
    })
    .join("\n");
}

function outlineInstruction(selectedOutline) {
  if (!selectedOutline) return null;
  const n = selectedOutline.sections.length;
  return `The student already approved this exact outline — follow its section headings and order precisely (do not add, remove, merge, or reorder the numbered top-level sections):
${formatOutline(selectedOutline)}

For any section listed above that has numbered subsections, you MUST write each one as a literal markdown sub-heading on its own line, in the exact form "### <number> <heading>" (e.g. "### 3.1 Quantitative Approaches"), immediately before that subsection's own content, within that section's content field. Do not skip this — every subsection listed in the outline must appear as its own numbered "###" sub-heading in the output, not just referenced in prose.

CRITICAL — your response's "sections" array must have exactly ${n + 1} entries, not ${n}: entry [0]'s "heading" field must contain ONLY the actual document title text itself (e.g. "The Impact of Remote Work on Team Productivity" — a few words, no label like "Title" or "Document Title", no colon, no quotation marks), and its "content" field must be an empty string (no body prose, no subsections). It is NOT one of the ${n} outline sections above and is never numbered. Entry [1] is outline section "1" above, entry [2] is outline section "2", and so on through entry [${n}] = outline section "${n}". Never fold outline section "1"'s actual content into entry [0] — the title is always its own separate, minimal entry.`;
}

// Visual elements are strictly opt-in per element type (the student checks
// which kinds they want, if any) — this only ever grants permission to use
// a type the student selected, and even then only where the model judges it
// actually helps; it's never a requirement to use every allowed type.
const VISUAL_ELEMENT_LABELS = { tables: "tables", charts: "charts/graphs" };

const DEFAULT_VISUAL_ELEMENTS_MAX = 3;

// Tables and charts each get their own hard limit (student picks both
// independently on the Generate form) instead of one combined cap — a
// student who explicitly asked for, say, 2 charts shouldn't have them
// silently squeezed out by tables eating the same shared budget.
function visualElementsInstruction(visualElements, tablesMax, chartsMax) {
  if (!visualElements?.length) {
    return "Do not include any tables or charts in this document — write prose and lists only.";
  }
  const maxTables = visualElements.includes("tables")
    ? Number.isFinite(tablesMax) ? tablesMax : DEFAULT_VISUAL_ELEMENTS_MAX
    : 0;
  const maxCharts = visualElements.includes("charts")
    ? Number.isFinite(chartsMax) ? chartsMax : DEFAULT_VISUAL_ELEMENTS_MAX
    : 0;
  const allowed = visualElements.map((v) => VISUAL_ELEMENT_LABELS[v]).filter(Boolean);
  const bothAllowed = visualElements.includes("tables") && visualElements.includes("charts");
  const limitParts = [];
  if (maxTables > 0) limitParts.push(`at most ${maxTables} table${maxTables === 1 ? "" : "s"}`);
  if (maxCharts > 0) limitParts.push(`at most ${maxCharts} chart${maxCharts === 1 ? "" : "s"}/graph${maxCharts === 1 ? "" : "s"}`);
  const parts = [
    `You may use the following visual elements where — and only where — they genuinely aid comprehension (a comparison, a numeric trend, a breakdown of categories): ${allowed.join(", ")}. Do not force one into every section; most sections should stay plain prose. Never use a table merely to restate a bulleted list, and never fabricate numbers for a chart that aren't grounded in the task's content.

HARD LIMIT: use ${limitParts.join(" and ")} across the ENTIRE document, not per section — most documents genuinely need fewer than the max. Do not add one to every section just because you're allowed to.${
      bothAllowed
        ? ` Both tables and charts are allowed here — actively consider a chart first for anything that's fundamentally a number series or comparison across categories (a chart communicates that faster than a table does), and reach for a table only for content that doesn't reduce to plottable numbers (qualitative comparisons, multi-attribute breakdowns).`
        : ""
    }

NEVER create your own "Table of Contents" — as a table, a list, or anything else. The export system builds the real table of contents separately; a hand-written one in the body would be a duplicate and is never wanted, regardless of whether tables are allowed.`,
  ];
  if (maxTables > 0) {
    parts.push(
      `For a table, use standard GitHub-flavored markdown pipe-table syntax with a header row and a separator row, e.g.:
| Column A | Column B |
| --- | --- |
| value | value |
Never use an em dash (—) inside a table cell — rewrite as a comma, a colon, or two shorter cells instead.`
    );
  }
  if (maxCharts > 0) {
    parts.push(
      `For a chart, emit a fenced code block with the language tag "chart" whose body is ONLY a JSON object (no other text inside the fence), in this exact shape:
\`\`\`chart
{"chartType": "bar", "title": "Short chart title", "labels": ["Label 1", "Label 2"], "series": [{"name": "Series name", "data": [1, 2]}]}
\`\`\`
"chartType" must be "bar", "line", or "pie". For "pie", include exactly one series. Keep labels short (a few words). Never use an em dash (—) in the chart's title or any label — rewrite with a comma, a colon, or shorter wording instead.`
    );
  }
  return parts.join("\n\n");
}

// Stable per-position ID (S1, S2, ...) each citation's source_url must echo
// back exactly. A plain sequential ID is far more reliable for the model to
// reproduce verbatim than asking it to copy back an arbitrary URL or title
// string — the previous scheme caused legitimate citations (especially
// student-supplied sources, which have no URL at all) to get flagged as
// "fabricated or misattributed" purely from imprecise echoing, not because
// the citation was actually invented.
export function sourcePoolId(index) {
  return `S${index + 1}`;
}

function sourcePoolText(sourcePool) {
  if (!sourcePool?.length) {
    return "No source material was provided. Do not include any citations or fabricate any — leave the citations array empty.";
  }
  return `You may ONLY cite from this list of real sources — never invent a citation not on this list, and never cite anything not listed here. Every citation's "source_url" field must be set to the exact ID shown below (e.g. "S1"), never the title or URL text itself:\n${sourcePool
    .map((s, i) => `${sourcePoolId(i)}: ${s.title}${s.url ? ` (${s.url})` : ""}`)
    .join("\n")}`;
}

// Only meaningful when there's actually a source pool to cite from — a
// footnote-style request over an empty pool has nothing to change.
function citationFormatInstruction(sourcePool, useFootnotes) {
  if (!sourcePool?.length || !useFootnotes) return "";
  return `\n\nUse footnote-style citations, not inline parenthetical ones: mark each citation in the body text with a superscript-style numbered marker immediately after the relevant claim (e.g. "...as shown in prior research.^1"), numbered sequentially starting at 1 within each section. At the end of that section's content, add a blank line followed by a "Notes" heading (as a markdown "#### Notes" sub-heading) and a numbered list giving the full source for each marker used in that section, in order. Never use inline "(Author, Year)" parenthetical citations when this mode is on.`;
}

const SYSTEM_PROMPT = `You write a complete academic/assignment draft as a single structured response
matching the given schema exactly. The student will review and edit this
before anything is exported — this is a first draft, not submission-ready
text, but it should be genuinely thorough and well-developed, not an
outline. Write real depth in every section — examples, reasoning,
elaboration — not topic sentences. Do not mention that you are an AI, do not
describe the document's own formatting (font/margins/spacing are applied
separately), and do not add a title-page or table-of-contents section —
those are generated separately by the export system, not part of the body.
Never include a standalone "Executive Summary" (or "Summary"/"Overview")
section — start the first section directly with the actual topic
(e.g. Introduction/Background), not a summary of the document. Never use
an em dash (—) anywhere in the text — rewrite as a comma, a period into two
sentences, a colon, or parentheses instead, whichever reads most naturally.

WRITING STYLE — apply to every sentence, on top of the tone and style
profile given below:
- Vary sentence length. Mix short and long sentences naturally.
- Never use: delve, crucial, multifaceted, leverage, utilise, comprehensive,
  robust, showcase, moreover, furthermore, it is important to note, it is
  worth noting, in conclusion, in summary, one must consider, this
  highlights, this demonstrates.
- Occasionally start a sentence with And or But.
- Where appropriate, vary how paragraphs open — avoid starting every
  paragraph the same way.
This list is a living one and will grow as more of these tics are spotted —
treat it as a floor, not an exhaustive list: if a phrase reads like a
generic AI-writing tic even though it isn't listed above, avoid it anyway.`;

function sharedContextBlock({ taskBrief, subject, assignmentType, thesisAngle, academicLevel, toneValue, styleProfile, language }) {
  return `Task description:
${taskBrief}

Subject / field: ${subject || "not specified"}
Assignment type: ${assignmentType || "not specified"}
Thesis / angle: ${thesisAngle || "not specified — choose a reasonable angle yourself"}
Student's academic level: ${academicLevel || "not specified"}
Tone: ${toneLabel(toneValue)}
Student's writing style profile (inform phrasing, never fabricate facts): ${styleDescription(styleProfile)}
${language && language !== "English" ? `Output language: write the ENTIRE document — every heading, every sentence — in ${language}, not English. Keep any student-supplied source titles/quotations in their original language if quoting directly, but all original prose must be in ${language}.` : "Output language: English."}`;
}

function buildSingleCallPrompt(context) {
  const { wordMin, wordMax, sourcePool, template, sectionInstruction, previousDraft, selectedOutline, visualElements, tablesMax, chartsMax, useFootnotes } = context;
  const revisionNote = sectionInstruction
    ? `\n\nThe student has feedback on a previous draft that this new draft should address:\n"${sectionInstruction}"\n\nPrevious draft (for context only, this is a fresh draft):\n${previousDraft || "(none)"}`
    : "";

  const structureBlock = selectedOutline
    ? outlineInstruction(selectedOutline)
    : `Structure guidance for this assignment type: ${template.promptFragment}
Suggested section scaffold (adapt as needed, doesn't have to match exactly): ${template.sectionScaffold.join(" -> ")}
This document should have roughly ${template.expectedSections.min}-${template.expectedSections.max} sections.`;

  return `${sharedContextBlock(context)}

Target total length: ${wordMin}-${wordMax} words. Plan section lengths to sum within this
range — do not dramatically overshoot (a document twice the requested length
is as wrong as one half the requested length).

${structureBlock}

${sourcePoolText(sourcePool)}${citationFormatInstruction(sourcePool, useFootnotes)}${revisionNote}

${visualElementsInstruction(visualElements, tablesMax, chartsMax)}`;
}

// Even with schema-constrained decoding, output that gets cut off by hitting
// maxTokens (hidden reasoning tokens eating the budget, or an
// underestimated section length) still produces invalid, truncated JSON —
// strict mode guarantees well-formed output only if generation actually
// finishes. Retrying with a larger budget recovers from that instead of
// failing the whole job over one truncated call. Each retry re-runs the
// ENTIRE call from scratch (the previous, discarded attempt is still paid
// for) — capped at 2 attempts total and a gentler 1.3x growth (was 3
// attempts / 1.5x, worst case ~4.75x the cost of one clean call) so a
// truncation streak costs at most ~2.3x instead of ~4.75x. The real fix for
// truncation frequency is giving the model enough thinking budget up front
// (see llmClient.js's geminiThinkingBudget) — this cap is just a backstop.
const STRUCTURED_RETRY_ATTEMPTS = 2;

async function requestStructured({ system, prompt, maxTokens, jobId }) {
  let tokens = maxTokens;
  let lastError;
  for (let attempt = 0; attempt < STRUCTURED_RETRY_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      console.warn(
        `[generate] structured call truncated/invalid on attempt ${attempt}, retrying at ${tokens} maxTokens (attempt ${attempt + 1}/${STRUCTURED_RETRY_ATTEMPTS}): ${lastError?.message}`
      );
    }
    const raw = await completeText({
      system,
      prompt,
      maxTokens: tokens,
      tier: "main",
      schema: providerSchema(),
      reasoningEffort: "low",
      jobId,
      action: "draft_section",
    });
    // Only strips a fence that wraps the ENTIRE response (some models wrap
    // their whole structured reply in a ```json ... ``` block) — a global
    // replace here would also destroy any ```chart fence legitimately
    // embedded inside a section's content string, since that content is
    // itself sitting inside this same raw text as a JSON string value.
    let cleaned = raw.trim();
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/, "").replace(/```\s*$/, "");
    }
    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    if (jsonStart !== -1 && jsonEnd !== -1) {
      try {
        return JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
      } catch (err) {
        lastError = err;
      }
    } else {
      lastError = new Error("Structured generation did not return parseable JSON.");
    }
    tokens = Math.min(Math.ceil(tokens * 1.3), 12000);
  }
  throw new Error(`Structured generation did not return parseable JSON after ${STRUCTURED_RETRY_ATTEMPTS} attempts: ${lastError.message}`);
}

// `keepEmptyFirst`: only true when `rawSections` is a FULL document's
// sections array (index 0 = the title-only slot, which is *supposed* to
// have empty content — dropping it here would lose the title entirely for
// any model output that actually complied with that instruction). False
// (the default) for the per-section drafting loop in generatePerSection,
// where `rawSections` is just that one call's single-entry response and
// index 0 there means "this section's own content", not the document's
// title slot — an empty one there is a genuine failure to filter out, not
// something to preserve.
function normalizeSections(rawSections, { keepEmptyFirst = false } = {}) {
  return (Array.isArray(rawSections) ? rawSections : [])
    .map((s) => ({
      heading: String(s?.heading || "").trim() || "Untitled section",
      content: String(s?.content || "").trim(),
    }))
    .filter((s, i) => (keepEmptyFirst && i === 0) || s.content);
}

function normalizeCitations(rawCitations) {
  return (Array.isArray(rawCitations) ? rawCitations : [])
    .filter((c) => c && typeof c.text === "string" && c.text.trim())
    .map((c) => ({ text: c.text.trim(), source_url: c.source_url || null }));
}

// Word count is always recomputed from the actual content, never trusted
// from the model's self-reported `word_count`/`total_word_count` fields —
// those are informational-only in the schema (see schema.js).
//
// For paths that seed a dedicated title-only section[0] (generateSingleCall
// always does via its schema instructions; generatePerSection does only
// when an outline is in play — see its own comment), that slot is meant to
// have empty content (render.js renders it as the document's H1 and
// nothing else; extractTitle() in docxRenderer.js strips that H1 out for
// the cover page). The prompts ask the model to leave its content empty,
// but that's a request, not a guarantee — when the model ignores it and
// writes real prose into the title slot anyway, extractTitle() still only
// strips the heading, so that prose survives as a stray, heading-less
// paragraph at the very start of the body. Forced empty here,
// unconditionally, rather than trusting compliance. Callers that never
// seeded a title slot (generatePerSection's non-outline branch, where
// section[0] is genuine section-1 content) must NOT call this.
function enforceEmptyTitleSlot(sections) {
  if (sections.length > 0 && sections[0].content) {
    sections[0] = { ...sections[0], content: "" };
  }
  return sections;
}

function assemble(sections, citations, { hasTitleSlot = true } = {}) {
  const normalized = hasTitleSlot ? enforceEmptyTitleSlot(sections) : sections;
  return {
    sections: normalized,
    total_word_count: normalized.reduce((sum, s) => sum + wordCount(s.content || ""), 0),
    citations,
  };
}

// Beyond this target, a single completion asking for the whole document at
// once risks running out of maxTokens mid-generation and truncating (even
// under schema-constrained decoding, a token budget cutoff still cuts off
// content) — bound each call's output the same way the old per-section
// drafting pipeline did, just with every call now schema-constrained.
const SINGLE_CALL_WORD_CEILING = 2000;

async function generateSingleCall(context) {
  const prompt = buildSingleCallPrompt(context);
  const targetWordCount = Math.round((context.wordMin + context.wordMax) / 2);
  const maxTokens = Math.min(Math.max(Math.ceil(targetWordCount * 4), 2000), 12000);
  const parsed = await requestStructured({ system: SYSTEM_PROMPT, prompt, maxTokens, jobId: context.jobId });
  return assemble(normalizeSections(parsed.sections, { keepEmptyFirst: true }), normalizeCitations(parsed.citations));
}

const SECTION_SYSTEM_PROMPT = `You write ONE section of an academic/assignment draft, returned as a single
structured entry matching the given schema — a separate step already planned
the section list, and a separate step will assemble everything into the
final document. Write genuinely thorough, real content — not an outline —
landing close to the target word count for this section: neither stopping
short nor padding past it.`;

// A cheap, dedicated planning-tier call for just the document title, made
// upfront when an outline is in play — generatePerSection's per-section
// loop below never produces a title entry itself (unlike the single-call
// path's schema, which asks for one directly), and validate.js's
// SECTION_COUNT_MISMATCH check requires selectedOutline.length + 1
// sections. Without this, every single outline-based generation used to
// fail that check on its first attempt and pay for a full "repair" call
// (among the most expensive action types logged) just to add the missing
// title — this generates it correctly the first time instead.
async function generateTitleSection(context) {
  const { taskBrief, selectedOutline } = context;
  const prompt = `Task description:\n${taskBrief}\n${
    selectedOutline ? `\nApproved outline:\n${formatOutline(selectedOutline)}` : ""
  }\n\nWrite a short, specific title for this document — a few words, capturing the actual topic (not a generic label like "Essay" or "Report").`;
  const raw = await completeText({
    system:
      'You write short, specific academic document titles. Output ONLY the title text itself, nothing else — no quotation marks, no label like "Title:", no trailing period, no explanation.',
    prompt,
    maxTokens: 40,
    tier: "planning",
    jobId: context.jobId,
    action: "title",
  });
  const title = raw.trim().replace(/^["']|["']$/g, "").replace(/^title:\s*/i, "").replace(/\.$/, "");
  return { heading: title || "Academic Draft", content: "" };
}

async function generatePerSection(context) {
  const { wordMin, wordMax, sourcePool, template, selectedOutline, visualElements, tablesMax, chartsMax, useFootnotes } = context;
  const targetWordCount = Math.round((wordMin + wordMax) / 2);

  // When the student picked an outline, its exact top-level sections are
  // the plan — no re-deriving a generic scaffold count. Otherwise fall back
  // to the assignment-type template the way this always worked.
  const headings = selectedOutline
    ? selectedOutline.sections.map((s) => `${s.number} ${s.heading}${s.description ? ` — ${s.description}` : ""}`)
    : null;
  const sectionCount = headings
    ? headings.length
    : Math.min(Math.max(template.expectedSections.min, 4), template.expectedSections.max);
  const perSectionWords = Math.round(targetWordCount / sectionCount);

  const sections = selectedOutline ? [await generateTitleSection(context)] : [];
  const citations = [];
  let runningSummary = "";

  for (let i = 0; i < sectionCount; i++) {
    const outlineSection = selectedOutline?.sections[i];
    const subsectionInstruction =
      outlineSection?.subsections?.length > 0
        ? `\nThis section has these numbered subsections — write each one as a literal markdown sub-heading on its own line, in the exact form "### <number> <heading>" (e.g. "### 3.1 Quantitative Approaches"), immediately before that subsection's content:\n${outlineSection.subsections.map((sub) => `${sub.number} ${sub.heading}`).join("\n")}`
        : "";

    const sectionDirective = headings
      ? `This is section ${i + 1} of ${sectionCount}, from the student's approved outline: "${headings[i]}".
Write this exact section (use its heading, or a close natural variant — return exactly one entry in the sections array).${subsectionInstruction}`
      : `This is section ${i + 1} of ${sectionCount} in a document structured as: ${template.sectionScaffold.join(" -> ")}.
Write the section that corresponds to "${template.sectionScaffold[Math.min(i, template.sectionScaffold.length - 1)]}" (choose an appropriate specific heading for it — return exactly one entry in the sections array).`;

    const prompt = `${sharedContextBlock(context)}

${sectionDirective}
Target length for this section: ~${perSectionWords} words — aim to land close to this, not noticeably
short (a stub) or noticeably long (padding). Overshooting is just as wrong as falling short: every
section overshooting a little compounds into a document well past the student's requested length.
What's already been written so far: ${runningSummary || "(nothing yet — this is the opening section)"}

${sourcePoolText(sourcePool)}${citationFormatInstruction(sourcePool, useFootnotes)}
Only include a citation in this call's citations array if this specific section actually cites something.

${visualElementsInstruction(visualElements, tablesMax, chartsMax)}`;

    const maxTokens = Math.min(Math.max(Math.ceil(perSectionWords * 4), 1200), 8000);
    const parsed = await requestStructured({ system: SECTION_SYSTEM_PROMPT, prompt, maxTokens, jobId: context.jobId });
    const [section] = normalizeSections(parsed.sections);
    if (section) {
      sections.push({ heading: section.heading, content: section.content });
      runningSummary += `\n${section.heading}: ${section.content.slice(0, 250)}...`;
    }
    citations.push(...normalizeCitations(parsed.citations));
  }

  // Only enforce the empty-title-slot invariant when a title slot was
  // actually seeded above (selectedOutline present) — otherwise
  // sections[0] is genuine section-1 content, not a title placeholder,
  // and blanking it would destroy real content.
  return assemble(sections, citations, { hasTitleSlot: Boolean(selectedOutline) });
}

/**
 * Generates a structured draft: { sections: [{heading, content}],
 * total_word_count, citations: [{text, source_url}] }. Chooses a single
 * schema-constrained call for shorter targets, or several assembled
 * per-section schema-constrained calls for longer ones. `context.sourcePool`
 * (from sourceCitations.js) is the only thing the model is allowed to cite
 * — enforced by prompt instruction here and checked for real by
 * validate.js, which doesn't trust the model to have actually complied.
 */
export async function generate(context) {
  const template = getAssignmentTemplate(context.assignmentType);
  const targetWordCount = Math.round((context.wordMin + context.wordMax) / 2);
  const fullContext = { ...context, template };

  if (targetWordCount <= SINGLE_CALL_WORD_CEILING) {
    return generateSingleCall(fullContext);
  }
  return generatePerSection(fullContext);
}

// Only the opening ~1200 words go into the summary prompt — plenty of
// context for one sentence, and keeps this a cheap, fast call regardless of
// how long the actual document is (a 5000-word draft shouldn't cost 4x as
// much to summarize as a 1000-word one).
const SUMMARY_CONTEXT_CHAR_LIMIT = 6000;

/**
 * One extra lightweight call (planning tier — cheap, fast) after a draft is
 * fully assembled, producing a single plain-English sentence describing
 * what the document is actually about. Shown on the dashboard list and
 * Review page so a project is recognizable without opening it — never
 * blocks or fails the generation job itself if it errors (see
 * pipeline.js's caller).
 */
export async function summarizeDraft(draft, { language, jobId } = {}) {
  // Accepts either the structured draft (pipeline.js, before markdown
  // rendering) or an already-rendered markdown string (generation.js's
  // lazy backfill for jobs that predate this feature).
  const excerpt = (
    typeof draft === "string"
      ? draft
      : draft.sections.map((s) => `${s.heading}\n${s.content}`).join("\n\n")
  ).slice(0, SUMMARY_CONTEXT_CHAR_LIMIT);

  const summary = await completeText({
    system:
      "You summarize academic documents in exactly one sentence, plain and specific " +
      "(what it's actually about, not generic filler like 'This document discusses...'). " +
      "Output ONLY the sentence, no quotes, no preamble.",
    prompt: excerpt,
    maxTokens: 80,
    // This is a single throwaway sentence — no multi-step reasoning needed.
    // Without this, Gemini 3/latest models (which can't disable thinking)
    // burn most or all of the 80-token budget on hidden reasoning before
    // writing anything visible, truncating the summary mid-word (see the
    // thinking-budget writeup in llmClient.js's completeWithGemini).
    reasoningEffort: "low",
    tier: "planning",
    jobId,
    action: "summary",
  });

  const cleaned = summary.trim().replace(/^["']|["']$/g, "");
  return cleaned || null;
}
