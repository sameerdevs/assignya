import { completeText } from "../llmClient.js";

// Matches the frontend's NUMBER_OF_SOURCES_OPTIONS dropdown values exactly.
const CITATION_COUNT_MAP = { "0": 0, "3": 3, "5": 5, "8+": 8 };

const SEARCH_SYSTEM_PROMPT = `You are a research assistant finding real, currently-accessible sources for a
student's assignment. Use web search to find actual sources — do not invent
titles, URLs, or publications. List each source on its own line as:
TITLE | URL
Nothing else — no numbering, no commentary, no formatting beyond that.`;

// Each pasted line is treated as one already-known source. These have no
// URL to verify against — they're trusted because the student supplied
// them directly, not because they were retrieved, so they're tagged
// userSupplied so downstream validation doesn't hold them to the same
// "must be a real retrieved URL" bar as searched sources.
function parseKnownSources(knownSourcesText) {
  if (!knownSourcesText?.trim()) return [];
  return knownSourcesText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ url: null, title: line, userSupplied: true }));
}

// The model doesn't always put a bare URL in the "URL" column despite the
// instruction — web-search-augmented OpenAI responses often cite sources as
// markdown-style "([domain](https://actual-url?utm_source=openai))" inline
// markers, and that whole wrapper can end up as the column's raw text. If
// the pool stores that wrapper verbatim, it will never match the clean URL
// the drafting model later puts in a citation's source_url — extract just
// the URL substring so both sides can agree on the same identifier.
function extractCleanUrl(raw) {
  const match = raw.match(/https?:\/\/[^\s)\]"'<>]+/);
  return match ? match[0] : raw;
}

function parseSearchResults(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [titlePart, urlPart] = line.split("|").map((s) => s?.trim());
      return urlPart ? { url: extractCleanUrl(urlPart), title: titlePart || urlPart } : null;
    })
    .filter(Boolean);
}

/**
 * Builds the pool of real sources a draft is allowed to cite from — the
 * student's own pasted references plus, if more are still needed to hit the
 * requested count, sources found via each provider's built-in web search /
 * grounding tool (never invented by the drafting model itself). generate.js
 * is given this pool and told to cite only from it; validate.js checks every
 * citation in the final draft traces back to an entry here.
 */
export async function sourceCitations({
  knownSources,
  numberOfSources,
  citationStyle,
  subject,
  taskBrief,
  jobId = null,
  // "Research mode" on the Generate form — false means "use only my
  // instructions": the draft is built strictly from knownSources, never
  // anything found independently, even if that's short of the requested count.
  allowSearch = true,
}) {
  const requestedCount = CITATION_COUNT_MAP[numberOfSources] ?? 0;
  const known = parseKnownSources(knownSources);

  if (!citationStyle || citationStyle === "None" || (requestedCount === 0 && known.length === 0)) {
    return { citations: [], usedSearch: false };
  }

  const stillNeeded = allowSearch ? Math.max(requestedCount - known.length, 0) : 0;
  if (stillNeeded === 0) {
    return { citations: known, usedSearch: false };
  }

  let searched = [];
  let usedSearch = false;
  try {
    usedSearch = true;
    const prompt = `Find ${stillNeeded} real, relevant, currently-accessible source${stillNeeded === 1 ? "" : "s"} for a ${subject || "general"} assignment on this topic:\n\n${taskBrief}`;
    const { text, citations } = await completeText({
      system: SEARCH_SYSTEM_PROMPT,
      prompt,
      maxTokens: 800,
      tier: "planning",
      webSearch: true,
      jobId,
      action: "source_citations",
    });

    // Prefer the provider's own structural grounding metadata (Gemini) when
    // it includes titles — it's a verified retrieval, not a text scrape.
    // The OpenAI path's web_search_options doesn't return structured
    // annotations (see llmClient.js's extractOpenAICitations), so its
    // `citations` only has bare URLs with no title — for that path, parse
    // the model's own "TITLE | URL" lines from its response text instead,
    // which at least pairs a title with each URL it already cited.
    const structural = (citations || []).filter((c) => c.url && c.title);
    const source = structural.length > 0 ? structural : parseSearchResults(text);
    searched = source
      .slice(0, stillNeeded)
      .map((c) => ({ url: c.url, title: c.title || c.url, userSupplied: false }));
  } catch (err) {
    console.warn(`Source search failed (${err.message}) — proceeding with ${known.length} known source(s) only.`);
  }

  return { citations: [...known, ...searched], usedSearch };
}
