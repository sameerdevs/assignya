import { completeText } from "./llmClient.js";

const SYSTEM_PROMPT = `You analyze a student's formatting/citation guidelines document and extract
the concrete, machine-usable formatting rules from it. This output is used
directly to configure a Word document renderer (font, size, spacing,
margins) and to set a hard word-count target for a draft generator — so be
precise and prefer a specific number over a vague one.

Respond with ONLY a JSON object (no markdown fences, no commentary) with
exactly these keys:
{
  "font_family": string,        // e.g. "Times New Roman", "Arial", "Calibri".
                                  // Default to "Times New Roman" if not stated.
  "font_size_pt": number,        // e.g. 12. Default to 12 if not stated.
  "line_spacing": "single" | "1.5" | "double", // Default to "double" if not stated
                                  // (near-universal academic default).
  "paragraph_spacing_pt": number, // Space added after each paragraph, in
                                  // points. Default to 8 if not stated.
  "margin_inches": number,       // Default to 1 if not stated.
  "citation_style": string,      // e.g. "APA 7th edition", "MLA", "Chicago",
                                  // or the specific institutional standard named.
                                  // Default to "APA" if nothing is stated.
  "target_word_count": number,   // A SPECIFIC target, not a range. If the
                                  // guidelines state a page range (optionally
                                  // varying by degree level — use the
                                  // student's academic level, given below, to
                                  // pick the right row), convert using
                                  // ~400-450 words/page for double-spaced
                                  // 12pt text (adjust the per-page estimate
                                  // if font size or spacing differ from
                                  // that). Pick a value near the TOP of the
                                  // stated range, not the bottom, since
                                  // under-length drafts are a common failure
                                  // mode this number exists to prevent. If a
                                  // word count is stated directly, use it. If
                                  // nothing about length is stated, use 1800.
  "required_components": [ string ], // any of: "title_page", "table_of_contents",
                                  // "list_of_figures", "list_of_abbreviations",
                                  // "reference_list", "appendices" — only ones
                                  // explicitly implied by the guidelines text.
  "notes": string                // one short sentence explaining your
                                  // target_word_count calculation, for logging.
}`;

const DEFAULTS = {
  font_family: "Times New Roman",
  font_size_pt: 12,
  line_spacing: "double",
  paragraph_spacing_pt: 8,
  margin_inches: 1,
  citation_style: "APA",
  target_word_count: 1800,
  required_components: [],
  // Not extracted from prose guidelines — these are always student-chosen
  // via the Generate form's manual overrides (see routes/generation.js),
  // so the default here is just the renderer fallback when unset.
  alignment: "left",
  page_numbers: true,
  notes: "Default spec — no guidelines provided or extraction failed.",
};

function clamp(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

/**
 * Extracts a structured, machine-usable formatting spec from the student's
 * free-text formatting guidelines (font, size, spacing, margins, citation
 * style, and — critically — a concrete target word count). Markdown, the
 * draft's intermediate representation, can't carry font/size/spacing
 * metadata, so this is the only way that information actually reaches the
 * document renderer instead of being prose the renderer never sees.
 */
export async function extractFormattingSpec(guidelinesText, academicLevel, jobId = null) {
  if (!guidelinesText?.trim()) {
    return { ...DEFAULTS };
  }

  try {
    const raw = await completeText({
      system: SYSTEM_PROMPT,
      prompt: `Student's academic level: ${academicLevel || "not specified"}\n\nFormatting guidelines:\n${guidelinesText}`,
      maxTokens: 600,
      tier: "planning",
      jsonMode: true,
      jobId,
      action: "formatting_spec",
    });

    const jsonStart = raw.indexOf("{");
    const jsonEnd = raw.lastIndexOf("}");
    const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));

    return {
      font_family: typeof parsed.font_family === "string" && parsed.font_family.trim()
        ? parsed.font_family.trim()
        : DEFAULTS.font_family,
      font_size_pt: clamp(parsed.font_size_pt, 8, 24, DEFAULTS.font_size_pt),
      line_spacing: ["single", "1.5", "double"].includes(parsed.line_spacing)
        ? parsed.line_spacing
        : DEFAULTS.line_spacing,
      paragraph_spacing_pt: clamp(parsed.paragraph_spacing_pt, 0, 24, DEFAULTS.paragraph_spacing_pt),
      margin_inches: clamp(parsed.margin_inches, 0.5, 2, DEFAULTS.margin_inches),
      citation_style: typeof parsed.citation_style === "string" && parsed.citation_style.trim()
        ? parsed.citation_style.trim()
        : DEFAULTS.citation_style,
      target_word_count: clamp(parsed.target_word_count, 300, 20000, DEFAULTS.target_word_count),
      required_components: Array.isArray(parsed.required_components)
        ? parsed.required_components.filter((c) => typeof c === "string")
        : [],
      alignment: DEFAULTS.alignment,
      page_numbers: DEFAULTS.page_numbers,
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
    };
  } catch (err) {
    console.error("Formatting spec extraction failed, using defaults:", err.message);
    return { ...DEFAULTS, notes: `Extraction failed (${err.message}); using defaults.` };
  }
}
