import { wordCount, sourcePoolId } from "./generate.js";

// Regex-level structural checks only, per the spec — not a semantic check
// that the citation content is actually correct, just that it has the
// hallmark shape a citation in that style would have. Deliberately lenient:
// the source pool only ever has title/URL (never full author/date
// bibliographic metadata), so a strict "Author, A. (Year)." pattern would
// reject perfectly legitimate output.
const CITATION_STYLE_PATTERNS = {
  APA: /\(.*(\d{4}|n\.d\.).*\)/,
  Harvard: /\(.*(\d{4}|n\.d\.).*\)/,
  Chicago: /\(.*(\d{4}|n\.d\.).*\)/,
  MLA: /".+"|https?:\/\//,
  IEEE: /^\[\d+\]/,
};

const SHORT_SECTION_WORD_FLOOR = 30;
const WORD_BAND_TOLERANCE = 0.1;

function sourceIdentifiers(sourcePool) {
  return new Set((sourcePool || []).map((_, i) => sourcePoolId(i)));
}

/**
 * Plain-code checks — no LLM call. Returns { valid, failures } where each
 * failure is { code, severity: "error"|"warn", message, detail }. "error"
 * failures drive the repair loop; "warn" failures (currently just
 * short-section flags) are surfaced but don't by themselves force a retry
 * once no error-level failures remain — see pipeline.js.
 */
export function validate(draft, { wordMin, wordMax, assignmentTemplate, citationStyle, sourcePool, selectedOutline }) {
  const failures = [];

  const minAllowed = Math.round(wordMin * (1 - WORD_BAND_TOLERANCE));
  const maxAllowed = Math.round(wordMax * (1 + WORD_BAND_TOLERANCE));
  const actualWords = draft.total_word_count;
  if (actualWords < minAllowed || actualWords > maxAllowed) {
    failures.push({
      code: "WORD_COUNT_OUT_OF_BAND",
      severity: "error",
      message: `Total word count is ${actualWords}, but the target band is ${wordMin}-${wordMax} words (allowing ${minAllowed}-${maxAllowed}).`,
      detail: { actualWords, wordMin, wordMax, minAllowed, maxAllowed },
    });
  }

  // A selected outline is an exact plan (student-approved) — check against
  // its actual section count, not the generic assignment-type range that
  // guided the outline options in the first place. +1 accounts for
  // draft.sections[0], which is always the dedicated title/opening slot
  // (see schema.js) and isn't one of the outline's own numbered sections —
  // without this offset, a validator requiring an exact N-section match
  // forces the model to fold the outline's real section 1 into the title
  // slot to pass, corrupting both the title and the numbering of every
  // section after it.
  const sectionCount = draft.sections.length;
  const { min: minSections, max: maxSections } = selectedOutline
    ? { min: selectedOutline.sections.length + 1, max: selectedOutline.sections.length + 1 }
    : assignmentTemplate.expectedSections;
  if (sectionCount < minSections || sectionCount > maxSections) {
    failures.push({
      code: "SECTION_COUNT_MISMATCH",
      severity: "error",
      message: `Document has ${sectionCount} section(s), expected ${minSections}-${maxSections} for this assignment type.`,
      detail: { sectionCount, minSections, maxSections },
    });
  }

  const pattern = citationStyle && citationStyle !== "None" ? CITATION_STYLE_PATTERNS[citationStyle] : null;
  if (pattern) {
    const malformed = draft.citations.filter((c) => !pattern.test(c.text));
    if (malformed.length > 0) {
      failures.push({
        code: "CITATION_FORMAT_INVALID",
        severity: "error",
        message: `${malformed.length} citation(s) don't match the expected ${citationStyle} format.`,
        detail: { malformed: malformed.map((c) => c.text) },
      });
    }
  }

  if (!sourcePool?.length && draft.citations.length > 0) {
    failures.push({
      code: "CITATIONS_WITHOUT_SOURCE_MATERIAL",
      severity: "error",
      message: `${draft.citations.length} citation(s) were included, but no source material was provided or found — these are fabricated.`,
      detail: { citations: draft.citations.map((c) => c.text) },
    });
  } else if (sourcePool?.length) {
    const validIds = sourceIdentifiers(sourcePool);
    const unmatched = draft.citations.filter((c) => !validIds.has(c.source_url));
    if (unmatched.length > 0) {
      failures.push({
        code: "CITATION_NOT_IN_SOURCE_POOL",
        severity: "error",
        message: `${unmatched.length} citation(s) don't match any entry in the provided/searched source pool — these are fabricated or misattributed.`,
        detail: { unmatched: unmatched.map((c) => c.text) },
      });
    }
  }

  const shortSections = draft.sections.filter((s) => wordCount(s.content) < SHORT_SECTION_WORD_FLOOR);
  if (shortSections.length > 0) {
    failures.push({
      code: "SHORT_SECTION",
      severity: "warn",
      message: `${shortSections.length} section(s) are under ${SHORT_SECTION_WORD_FLOOR} words and likely incomplete: ${shortSections.map((s) => s.heading).join(", ")}.`,
      detail: { headings: shortSections.map((s) => s.heading) },
    });
  }

  return {
    valid: failures.every((f) => f.severity !== "error"),
    failures,
  };
}
