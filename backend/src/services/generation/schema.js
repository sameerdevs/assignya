import { Type } from "@google/genai";

// Single canonical shape for a generated draft. Both provider adapters below
// derive from this one definition so the schema never drifts between
// providers — only the wire format (OpenAI's JSON Schema vs. Gemini's
// `Schema`/`Type` enum shape) differs.
export const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    sections: {
      type: "array",
      description: "The document's body sections, in order. The first section is the title/opening section.",
      items: {
        type: "object",
        properties: {
          heading: { type: "string", description: "Section heading, e.g. 'Background', 'Analysis'." },
          content: { type: "string", description: "The section's full prose content, no heading markup." },
          word_count: { type: "number", description: "Model's own estimate of this section's word count (informational only — the caller recomputes the real count)." },
        },
        required: ["heading", "content", "word_count"],
      },
    },
    total_word_count: {
      type: "number",
      description: "Model's own estimate of the full document's word count (informational only — the caller recomputes the real count).",
    },
    citations: {
      type: "array",
      description: "Citations actually used in the document, each corresponding to an entry in the provided source pool. Empty if no source pool was provided.",
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "The citation formatted for the requested citation style, e.g. an APA reference-list entry." },
          source_url: { type: "string", description: "The exact pool ID (e.g. \"S1\") of the source pool entry this citation corresponds to — copy the ID as given, never a URL or title." },
        },
        required: ["text", "source_url"],
      },
    },
  },
  required: ["sections", "total_word_count", "citations"],
};

// OpenAI's strict structured-output mode requires every object node to set
// additionalProperties: false and list every one of its own property keys in
// `required` (optionality has to be expressed via a nullable type instead) —
// this walks the canonical schema and applies that mechanically rather than
// hand-maintaining a second, stricter copy of the same shape.
function toStrictOpenAINode(node) {
  if (node.type === "object" && node.properties) {
    const properties = {};
    for (const [key, value] of Object.entries(node.properties)) {
      properties[key] = toStrictOpenAINode(value);
    }
    return { ...node, properties, required: Object.keys(node.properties), additionalProperties: false };
  }
  if (node.type === "array" && node.items) {
    return { ...node, items: toStrictOpenAINode(node.items) };
  }
  return node;
}

export function toOpenAISchema(name = "draft", schema = DRAFT_SCHEMA) {
  return {
    type: "json_schema",
    json_schema: {
      name,
      schema: toStrictOpenAINode(schema),
      strict: true,
    },
  };
}

// Gemini's Schema type uses its own `Type` enum (STRING/NUMBER/OBJECT/ARRAY)
// instead of JSON Schema's lowercase type strings, and has no
// `additionalProperties`/strict-mode concept — this is a plain type-name
// translation, not a stricter rewrite the way the OpenAI adapter is.
const GEMINI_TYPE_MAP = {
  object: Type.OBJECT,
  array: Type.ARRAY,
  string: Type.STRING,
  number: Type.NUMBER,
};

function toGeminiNode(node) {
  const converted = { type: GEMINI_TYPE_MAP[node.type], description: node.description };
  if (node.type === "object" && node.properties) {
    converted.properties = Object.fromEntries(
      Object.entries(node.properties).map(([key, value]) => [key, toGeminiNode(value)])
    );
    if (node.required) converted.required = node.required;
  }
  if (node.type === "array" && node.items) {
    converted.items = toGeminiNode(node.items);
  }
  return converted;
}

export function toGeminiSchema(schema = DRAFT_SCHEMA) {
  return toGeminiNode(schema);
}

// Structural shape of a single outline option, reused 3 times below.
const OUTLINE_SHAPE = {
  type: "object",
  properties: {
    summary: { type: "string", description: "One sentence describing this outline's overall approach/angle." },
    sections: {
      type: "array",
      description: "Top-level numbered sections, e.g. number '1', '2', '3'.",
      items: {
        type: "object",
        properties: {
          number: { type: "string", description: "e.g. '1', '2'." },
          heading: { type: "string" },
          description: { type: "string", description: "One sentence on what this section covers." },
          subsections: {
            type: "array",
            description: "Numbered subsections, e.g. '1.1', '1.2'. May be empty for a short section.",
            items: {
              type: "object",
              properties: {
                number: { type: "string", description: "e.g. '1.1'." },
                heading: { type: "string" },
              },
              required: ["number", "heading"],
            },
          },
        },
        required: ["number", "heading", "description", "subsections"],
      },
    },
  },
  required: ["summary", "sections"],
};

// Three numbered outline options for the student to choose between before
// any full prose gets written — catches a bad structure while it's still
// cheap to redo, instead of after paying for a full draft.
//
// Deliberately 3 separate required object keys, not one array with an
// "exactly 3" instruction — OpenAI's strict structured-output mode doesn't
// reliably enforce array-length constraints (minItems/maxItems aren't in
// its supported keyword subset), which is exactly why a prompt-only "return
// exactly 3" instruction was silently getting ignored down to 1. Required
// object keys, on the other hand, are a real strict-mode guarantee — the
// model literally cannot omit one and still produce valid output.
export const OUTLINE_OPTIONS_SCHEMA = {
  type: "object",
  properties: {
    outline_1: { ...OUTLINE_SHAPE, description: "First distinct outline option." },
    outline_2: { ...OUTLINE_SHAPE, description: "Second outline option — a genuinely different structural approach from the first, not a reworded variant." },
    outline_3: { ...OUTLINE_SHAPE, description: "Third outline option — genuinely different from both the first and second." },
    recommended_index: {
      type: "number",
      description: "Which outline (1, 2, or 3) is the single best overall fit for this specific assignment.",
    },
    recommended_reason: {
      type: "string",
      description: "One short sentence (under 15 words) explaining why that outline is recommended, e.g. 'Best balance of theoretical depth and practical application.'",
    },
  },
  required: ["outline_1", "outline_2", "outline_3", "recommended_index", "recommended_reason"],
};
