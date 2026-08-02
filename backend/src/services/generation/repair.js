import { completeText } from "../llmClient.js";
import { toOpenAISchema, toGeminiSchema } from "./schema.js";
import { wordCount, sourcePoolId } from "./generate.js";
import { env } from "../../config/env.js";

function providerSchema() {
  return env.llmProvider === "gemini" ? toGeminiSchema() : toOpenAISchema();
}

const REPAIR_SYSTEM_PROMPT = `You are correcting a previous draft that failed specific, named validation
checks. Return the FULL corrected document as a single structured response
matching the given schema — not a diff, not just the fixed part. Keep
everything that wasn't flagged as-is; only change what's needed to resolve
the listed issues. Do not introduce new problems while fixing the named ones
(e.g. don't blow past the word count band while expanding a short section).`;

function describeFailure(f) {
  return `- ${f.code}: ${f.message}`;
}

function buildRepairPrompt({ draft, failures, sourcePool, wordMin, wordMax, citationStyle, selectedOutline, language }) {
  const currentDraftSummary = draft.sections
    .map((s) => `## ${s.heading}\n${s.content}`)
    .join("\n\n");

  return `The previous draft failed these specific checks:
${failures.map(describeFailure).join("\n")}

Never use an em dash (—) anywhere in the corrected text — rewrite any as a comma, colon, or parentheses.
${language && language !== "English" ? `The corrected document must stay entirely in ${language} — do not revert any part of it to English.` : ""}

Target word band: ${wordMin}-${wordMax} words. Current total: ${draft.total_word_count}.
Citation style: ${citationStyle || "None"}.
${sourcePool?.length ? `Allowed sources (cite ONLY from this list; every citation's "source_url" must be set to the exact ID shown, e.g. "S1", never the title or URL text):\n${sourcePool.map((s, i) => `${sourcePoolId(i)}: ${s.title}${s.url ? ` (${s.url})` : ""}`).join("\n")}` : "No source material was provided — the citations array must be empty."}
${selectedOutline ? `\nThe student approved this exact outline — keep the corrected draft's sections matching it (same headings/order), don't restructure while fixing the issues above:\n${selectedOutline.sections.map((s) => `${s.number} ${s.heading}`).join("\n")}\nAny section with numbered subsections must keep them as literal "### <number> <heading>" markdown sub-headings within its content (e.g. "### 3.1 Quantitative Approaches") — don't drop these while fixing other issues.\nThe "sections" array must have exactly ${selectedOutline.sections.length + 1} entries: entry [0]'s "heading" field must contain ONLY the actual document title text itself (e.g. "The Impact of Remote Work on Team Productivity" — not a label like "Title" or "Document Title"), and its "content" field must be an empty string. It is not one of the outline sections and is never numbered. Entries [1]..[${selectedOutline.sections.length}] are outline sections "1".."${selectedOutline.sections.length}" in order. If the previous draft folded outline section "1" into the title entry, split them back apart.` : ""}

Previous draft:
${currentDraftSummary}

Return the corrected full document.`;
}

/**
 * Re-requests a corrected draft, naming the specific validate.js failures
 * rather than asking the model to "try again" blind. Only called for
 * error-severity failures — pipeline.js decides when to stop retrying.
 */
export async function repair({ draft, failures, sourcePool, wordMin, wordMax, citationStyle, selectedOutline, language, jobId = null }) {
  const prompt = buildRepairPrompt({ draft, failures, sourcePool, wordMin, wordMax, citationStyle, selectedOutline, language });
  const maxTokens = Math.min(Math.max(Math.ceil(draft.total_word_count * 4.5), 2000), 14000);

  const raw = await completeText({
    system: REPAIR_SYSTEM_PROMPT,
    prompt,
    maxTokens,
    tier: "main",
    schema: providerSchema(),
    reasoningEffort: "low",
    jobId,
    action: "repair",
  });

  const cleaned = raw.replace(/```json|```/g, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("Repair generation did not return parseable JSON.");
  }
  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));

  // index 0 is only a title-only slot when an outline is in play (see
  // buildRepairPrompt above and the matching comment in generate.js's
  // normalizeSections/assemble) — kept even with empty content in that
  // case, since dropping it would lose the title entirely for a model
  // output that actually complied; then its content is force-emptied
  // regardless of what the model returned, since that's a request, not a
  // guarantee, and a leaked paragraph there is exactly what produced a
  // document missing its "1 <heading>" line. Without an outline, index 0
  // is genuine section-1 content and neither adjustment applies.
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
