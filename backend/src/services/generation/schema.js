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
          source_url: { type: "string", description: "The URL of the source pool entry this citation corresponds to." },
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

export function toOpenAISchema(name = "draft") {
  return {
    type: "json_schema",
    json_schema: {
      name,
      schema: toStrictOpenAINode(DRAFT_SCHEMA),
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

export function toGeminiSchema() {
  return toGeminiNode(DRAFT_SCHEMA);
}
