import { completeText } from "../llmClient.js";
import { toOpenAISchema, toGeminiSchema } from "./schema.js";
import { wordCount, sourcePoolId } from "./generate.js";
import { env } from "../../config/env.js";

function providerSchema() {
  return env.llmProvider === "gemini" ? toGeminiSchema() : toOpenAISchema();
}

// A dedicated rewrite pass over an already-validated draft, aimed squarely
// at the signals AI-detection tools actually key on (uniform sentence
// length, symmetrical phrasing, even paragraph rhythm) — the base
// generate.js prompt already avoids a list of AI-writing tics, but that
// alone wasn't enough to keep drafts from scoring as fully AI-written.
// Content, structure, and citations must come out identical; only rhythm
// and word choice are meant to change.
const HUMANIZE_SYSTEM_PROMPT = `You are rewriting an already-complete, already-approved academic draft so it
reads less like AI-generated text and scores lower on AI-detection tools —
not by lowering quality, but by giving it the natural unevenness real human
writing has. Return the FULL document as a single structured response
matching the given schema, not a diff or a partial rewrite.

What to change, in every section:
- Vary sentence length aggressively. Mix short, blunt sentences with longer,
  winding ones, in no fixed pattern. AI text drifts toward uniform
  medium-length sentences — break that pattern up throughout, not just in
  a couple of places.
- Vary paragraph length and rhythm the same way — some paragraphs short,
  some longer, not a steady, even cadence.
- Avoid symmetrical, balanced phrasing ("not only X but also Y", "on one
  hand... on the other hand", perfectly parallel lists).
- Prefer more specific, individual word choices over generic ones.
- Never use: delve, crucial, multifaceted, leverage, utilise, comprehensive,
  robust, showcase, moreover, furthermore, it is important to note, it is
  worth noting, in conclusion, in summary, one must consider, this
  highlights, this demonstrates, or an em dash (—) anywhere.

What must NOT change, under any circumstances:
- Every fact, claim, number, and argument — meaning must stay identical.
- Every heading, in the exact same order, including any "### <number>
  <heading>" markdown sub-headings — keep exact text and position.
- Every citation: in-text citation markers or parentheticals, footnote
  markers (e.g. "^1"), and the citations array (its "text" and
  "source_url" fields) must be preserved exactly — same count, same
  wording, same source_url IDs. Never add, drop, renumber, or reword a
  citation.
- Any markdown table or \`\`\`chart fenced code block — copy these
  completely unchanged, verbatim, character for character.
- The number of sections, and the total length (stay close to the
  original word count — this is a rewrite, not a summary or an expansion).
- The document's language.`;

function buildHumanizePrompt({ draft, language, citationStyle, sourcePool }) {
  const currentDraftSummary = draft.sections.map((s) => `## ${s.heading}\n${s.content}`).join("\n\n");

  return `${language && language !== "English" ? `The rewritten document must stay entirely in ${language} — do not translate any part of it to English.\n\n` : ""}Citation style in use: ${citationStyle || "None"}.
${sourcePool?.length ? `Every citation must still map to one of these source IDs (unchanged from the original draft):\n${sourcePool.map((s, i) => `${sourcePoolId(i)}: ${s.title}${s.url ? ` (${s.url})` : ""}`).join("\n")}` : ""}

Original draft:
${currentDraftSummary}

Return the full rewritten document — same structure, same facts, same citations, just less detectable as AI-written.`;
}

/**
 * One extra full-document rewrite pass after a draft has already passed
 * validation, aimed at reducing AI-detector scores. Schema-constrained the
 * same way generate()/repair() are, so the response shape is guaranteed;
 * semantic preservation (citations, structure, meaning) relies on the
 * prompt plus the caller re-running validate() on the result and falling
 * back to the pre-humanize draft if anything drifted — this step is a
 * best-effort polish, never a reason to fail or degrade the pipeline.
 */
export async function humanizeDraft({ draft, sourcePool, citationStyle, selectedOutline, language, jobId = null }) {
  const prompt = buildHumanizePrompt({ draft, language, citationStyle, sourcePool });
  const maxTokens = Math.min(Math.max(Math.ceil(draft.total_word_count * 4.5), 2000), 14000);

  const raw = await completeText({
    system: HUMANIZE_SYSTEM_PROMPT,
    prompt,
    maxTokens,
    tier: "main",
    schema: providerSchema(),
    reasoningEffort: "low",
    jobId,
    action: "humanize",
  });

  const cleaned = raw.replace(/```json|```/g, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("Humanize generation did not return parseable JSON.");
  }
  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));

  // Same title-slot handling as generate.js/repair.js: index 0 is only a
  // dedicated title-only slot when an outline is in play.
  const sections = (Array.isArray(parsed.sections) ? parsed.sections : [])
    .map((s) => ({
      heading: String(s?.heading || "").trim() || "Untitled section",
      content: String(s?.content || "").trim(),
    }))
    .filter((s, i) => (selectedOutline && i === 0) || s.content);
  if (selectedOutline && sections.length > 0 && sections[0].content) {
    sections[0] = { ...sections[0], content: "" };
  }
  const citations = (Array.isArray(parsed.citations) ? parsed.citations : [])
    .filter((c) => c && typeof c.text === "string" && c.text.trim())
    .map((c) => ({ text: c.text.trim(), source_url: c.source_url || null }));

  return {
    sections,
    total_word_count: sections.reduce((sum, s) => sum + wordCount(s.content || ""), 0),
    citations,
  };
}
