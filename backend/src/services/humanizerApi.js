import { env } from "../config/env.js";

// Rephrasy's humanizer API (https://www.rephrasy.ai/api-solution) — the
// provider this app is actually integrated with. One call, one chunk of
// text in, one rewritten chunk out; "v3" is their current general-purpose
// model and "markdown" tells it the input has Markdown syntax so it
// doesn't mangle headings/formatting inside a chunk.
const HUMANIZER_MODEL = "v3";
// The provider caps a single request at 12,000 characters — chunks are kept
// comfortably under that so a request never gets rejected for length.
const MAX_CHUNK_CHARS = 11000;

async function humanizeChunk(text) {
  if (!env.humanizerApiUrl || !env.humanizerApiKey) {
    throw new Error("Humanizer API is not configured (set HUMANIZER_API_URL and HUMANIZER_API_KEY).");
  }

  const res = await fetch(env.humanizerApiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.humanizerApiKey}`,
    },
    body: JSON.stringify({
      text,
      model: HUMANIZER_MODEL,
      input_format: "markdown",
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Humanizer API request failed (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = await res.json();
  const humanized = data.output;
  if (typeof humanized !== "string" || !humanized.trim()) {
    throw new Error("Humanizer API returned no usable text.");
  }
  return humanized;
}

// A single call is only safe up to MAX_CHUNK_CHARS — this greedily packs
// paragraphs (blank-line-separated blocks) into as few sub-chunks as
// possible without crossing that limit, humanizes each independently, and
// rejoins them. Only kicked in for an unusually long section; the vast
// majority of sections fit in one call.
async function humanizeLongText(text) {
  const paragraphs = text.split(/\n\n+/);
  const chunks = [];
  let current = "";
  for (const para of paragraphs) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > MAX_CHUNK_CHARS && current) {
      chunks.push(current);
      current = para;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  const results = [];
  for (const chunk of chunks) {
    results.push(await humanizeChunk(chunk));
  }
  return results.join("\n\n");
}

// Every "# " or "## " heading line starts a new chunk; everything between
// two heading lines (the section body) travels as one unit. Headings
// themselves are never sent to the API — only the prose underneath them —
// so a rewrite can never rename, drop, or reorder a section. The final
// "## References" section is skipped entirely (citations are left
// untouched; rewriting a reference list is both pointless and risky).
function splitIntoChunks(markdown) {
  const lines = markdown.split("\n");
  const chunks = [];
  let heading = null;
  let bodyLines = [];

  const flush = () => {
    if (heading !== null || bodyLines.length > 0) {
      chunks.push({ heading, body: bodyLines.join("\n") });
    }
  };

  for (const line of lines) {
    if (/^#{1,2}\s/.test(line)) {
      flush();
      heading = line;
      bodyLines = [];
    } else {
      bodyLines.push(line);
    }
  }
  flush();
  return chunks;
}

/**
 * Runs the whole rendered Markdown draft through the humanizer, one section
 * at a time, preserving every heading verbatim. `onProgress(done, total)` is
 * called after each section finishes so a caller (the humanize worker) can
 * turn that into a percent for the Review/status page. A section that fails
 * or comes back empty falls back to its original text rather than losing
 * the section outright — matching the internal humanize pass's
 * never-worse-than-the-original guarantee (see generation/humanize.js).
 */
export async function humanizeMarkdownDraft(markdown, onProgress = () => {}) {
  // Checked once, up front, rather than letting it surface per-section:
  // every section would fail identically, and the per-section catch below
  // (a deliberate never-worse-than-the-original fallback for one-off
  // provider errors) would silently swallow all of them and report success
  // with the draft completely unchanged. A total misconfiguration needs to
  // fail loudly instead.
  if (!env.humanizerApiUrl || !env.humanizerApiKey) {
    throw new Error("Humanizer API is not configured (set HUMANIZER_API_URL and HUMANIZER_API_KEY).");
  }

  const chunks = splitIntoChunks(markdown);
  const humanizable = chunks.filter((c) => c.body.trim() && c.heading !== "## References");
  let done = 0;

  const rewritten = await Promise.all(
    chunks.map(async (chunk) => {
      if (!chunk.body.trim() || chunk.heading === "## References") {
        return chunk;
      }
      try {
        const body =
          chunk.body.length > MAX_CHUNK_CHARS ? await humanizeLongText(chunk.body) : await humanizeChunk(chunk.body);
        done += 1;
        onProgress(done, humanizable.length);
        return { ...chunk, body };
      } catch (err) {
        done += 1;
        onProgress(done, humanizable.length);
        console.warn(`[humanizer] section "${chunk.heading || "(untitled)"}" failed, keeping original: ${err.message}`);
        return chunk;
      }
    })
  );

  return rewritten.map((c) => (c.heading !== null ? `${c.heading}\n${c.body}` : c.body)).join("\n");
}
