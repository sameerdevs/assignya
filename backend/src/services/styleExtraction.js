import { completeText } from "./llmClient.js";

const SYSTEM_PROMPT = `You analyze a short "about me" paragraph written by a student and infer
writing-style attributes to help personalize future academic drafts. You are
extracting descriptive style signals only — never claims about the student's
identity, background, or protected characteristics.

Respond with ONLY a JSON object (no markdown fences) with exactly these keys:
{
  "sentence_length": "short" | "medium" | "long" | "varied",
  "vocabulary_register": "plain" | "moderate" | "formal" | "technical",
  "writing_tone": "formal" | "balanced" | "conversational",
  "argument_structure": "point-by-point" | "narrative" | "conclusion-first",
  "connector_words": [ up to 6 example connector/transition words the writer favors ],
  "field_of_study": "best-guess field of study or 'unspecified'"
}`;

/**
 * Extracts a structured style profile from the student's free-text paragraph.
 * Called once at signup; the result is stored but always remains editable by
 * the user (never a black box).
 */
export async function extractStyleAttributes(rawParagraph) {
  const raw = await completeText({
    system: SYSTEM_PROMPT,
    prompt: rawParagraph,
    maxTokens: 500,
    tier: "planning",
    action: "style_extraction",
  });

  try {
    const jsonStart = raw.indexOf("{");
    const jsonEnd = raw.lastIndexOf("}");
    const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
    return {
      sentence_length: parsed.sentence_length || "varied",
      vocabulary_register: parsed.vocabulary_register || "moderate",
      writing_tone: parsed.writing_tone || "balanced",
      argument_structure: parsed.argument_structure || "point-by-point",
      connector_words: Array.isArray(parsed.connector_words) ? parsed.connector_words.slice(0, 6) : [],
      field_of_study: parsed.field_of_study || "unspecified",
    };
  } catch {
    throw new Error("Could not parse style attributes from the LLM response.");
  }
}
