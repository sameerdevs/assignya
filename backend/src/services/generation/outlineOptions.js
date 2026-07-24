import { completeText } from "../llmClient.js";
import { toOpenAISchema, toGeminiSchema, OUTLINE_OPTIONS_SCHEMA } from "./schema.js";
import { getAssignmentTemplate } from "./assignmentTemplates.js";
import { env } from "../../config/env.js";

function providerSchema() {
  return env.llmProvider === "gemini"
    ? toGeminiSchema(OUTLINE_OPTIONS_SCHEMA)
    : toOpenAISchema("outline_options", OUTLINE_OPTIONS_SCHEMA);
}

const SYSTEM_PROMPT = `You plan academic/assignment document structures. Given the task details,
propose exactly 3 genuinely different, well-reasoned outline options — not
3 near-identical variations of the same structure. Each should be a numbered
outline (1., 1.1, 1.2, 2., ...) a student could immediately recognize as a
real, usable plan for their assignment. Do not write any body prose — only
section/subsection headings and a one-sentence description of what each
covers. Never include a standalone "Executive Summary" (or "Summary"/
"Overview") section — start the first numbered section directly with the
actual topic (e.g. Introduction/Background), not a summary of the document.
Never use an em dash (—) anywhere in the text — use a comma, colon, or
parentheses instead.`;

function buildPrompt({ taskBrief, subject, assignmentType, thesisAngle, academicLevel, wordMin, wordMax, template }) {
  return `Task description:
${taskBrief}

Subject / field: ${subject || "not specified"}
Assignment type: ${assignmentType || "not specified"}
Thesis / angle: ${thesisAngle || "not specified — each outline may take its own angle"}
Student's academic level: ${academicLevel || "not specified"}
Target length: ${wordMin}-${wordMax} words.

Structure guidance for this assignment type: ${template.promptFragment}
This document should have roughly ${template.expectedSections.min}-${template.expectedSections.max} top-level sections.`;
}

async function requestOutlineOptions(prompt) {
  // reasoningEffort is deliberately omitted — this runs on the "planning"
  // tier (gpt-4o-mini / gemini-flash), and gpt-4o-mini rejects
  // reasoning_effort outright (it's only valid for reasoning-capable models
  // like the main-tier gpt-5.5).
  const raw = await completeText({
    system: SYSTEM_PROMPT,
    prompt,
    // 3 full outlines with numbered subsections is verbose JSON — this
    // needs real headroom or the response gets cut off mid-object, which
    // produces syntactically invalid JSON even under schema-constrained
    // decoding (a token-budget cutoff still truncates content mid-structure).
    maxTokens: 8000,
    tier: "planning",
    schema: providerSchema(),
  });

  const cleaned = raw.replace(/```json|```/g, "");
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("Outline option generation did not return parseable JSON.");
  }
  const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
  // Schema requires all three keys present (see schema.js's comment on why
  // this is 3 required object keys, not one array with an "exactly 3"
  // instruction) — still guard against a provider that ignores strict mode.
  return [parsed.outline_1, parsed.outline_2, parsed.outline_3].filter(
    (o) => o && Array.isArray(o.sections) && o.sections.length > 0
  );
}

/**
 * Generates exactly 3 distinct, numbered outline options for the student to
 * choose between before any full prose is written (generate.js later locks
 * its structure to whichever one is selected — see its `selectedOutline`
 * param).
 */
export async function generateOutlineOptions(context) {
  const template = getAssignmentTemplate(context.assignmentType);
  const prompt = buildPrompt({ ...context, template });

  try {
    const outlines = await requestOutlineOptions(prompt);
    if (outlines.length > 0) return outlines;
  } catch (err) {
    console.warn(`Outline options failed to parse (${err.message}) — retrying once.`);
  }
  // One retry on parse failure or an empty result before giving up — same
  // reasoning as the draft pipeline's repair loop, just simpler since
  // there's nothing to name-and-fix yet (no content exists to critique).
  const outlines = await requestOutlineOptions(prompt);
  if (outlines.length === 0) {
    throw new Error("Outline option generation returned no outlines after retry.");
  }
  return outlines;
}
