import { completeText } from "../llmClient.js";
import { wordCount } from "./generate.js";
import { env } from "../../config/env.js";

// A rewrite pass over an already-validated draft, aimed squarely at the
// signals AI-detection tools actually key on (low perplexity — the model
// always reaching for the single most predictable next word/clause — and
// low burstiness — every sentence landing near the same length and shape).
// A single whole-document JSON rewrite at the base model's default settings
// wasn't enough to move drafts off a 100% AI-detected score: detectors like
// GPTZero are specifically trained against shallow, word-level
// paraphrasing, which is exactly what a light "swap some words" pass
// produces, and a single model's output still carries that model's own
// statistical fingerprint no matter how the prompt is worded.
//
// This version works section by section (plain text in, plain text out —
// no structured JSON, so there's no schema/parsing failure mode and
// citations/headings are never re-generated, just carried over verbatim)
// and runs up to two independent rewrite passes per section: the second
// pass, when a second provider's API key is actually configured, runs
// through the OTHER provider than the first pass used, so the result isn't
// just one model's fingerprint rewritten by itself. Each pass is checked
// for a sane word-count drift before being accepted; a rejected or failed
// pass simply keeps the previous version of that section rather than
// discarding the whole document.
const HUMANIZE_SYSTEM_PROMPT = `You are rewriting one section of an already-complete, already-approved
academic draft so it reads less like AI-generated text and scores lower on
AI-detection tools — not by lowering quality, but by giving it the natural
unevenness and unpredictability real human writing has. This must be a
genuine rewrite at the sentence and clause level, not a light polish or a
word-for-word synonym swap: AI-detection tools are specifically trained to
catch shallow paraphrasing where each sentence keeps its original shape, so
that alone will not work and defeats the purpose.

What to change:
- Restructure sentences, don't just reword them. Combine two short,
  evenly-built sentences into one longer one with a subordinate clause;
  split a long, symmetrically-built sentence into a short, blunt one
  followed by a fragment-like continuation. Reorder clauses within a
  sentence sometimes (lead with the conclusion, then the reasoning, or the
  reverse) instead of always the same subject-verb-object shape.
- Make sentence length genuinely unpredictable, not evenly alternating —
  real writing has runs of similar-length sentences and sudden outliers,
  not a neat short-long-short-long pattern, which is itself a detectable
  pattern.
- Never open every sentence or paragraph the same grammatical way. Vary
  between leading with a claim, an example, a specific detail, or an
  occasional question.
- Avoid symmetrical, balanced phrasing ("not only X but also Y", "on one
  hand... on the other hand") and perfectly parallel three-item lists —
  real writing is lumpier than that.
- Prefer specific, individual word choices over the safest, most generic
  synonym.
- Never use: delve, crucial, multifaceted, leverage, utilise, comprehensive,
  robust, showcase, moreover, furthermore, it is important to note, it is
  worth noting, in conclusion, in summary, one must consider, this
  highlights, this demonstrates, or an em dash (—) anywhere.

What must NOT change:
- Every fact, claim, number, and argument — meaning must stay identical.
- Any "### <number> <heading>" markdown sub-heading inside this section —
  keep its exact text and position.
- Every citation marker, parenthetical reference (e.g. "(Smith, 2020)"),
  and footnote marker (e.g. "^1") — preserve exactly, in the same position
  relative to the claim it supports. Never add, drop, or renumber one.
- Any markdown table or \`\`\`chart fenced code block — copy completely
  unchanged, verbatim, character for character.
- The section's approximate length — this is a rewrite, not a summary or
  an expansion.

Output ONLY the rewritten section content. No heading, no preamble, no
explanation, and no markdown code fence wrapping the whole response.`;

// A rewritten section landing wildly off the original's word count is the
// cheapest, most reliable signal something went wrong (padding, truncation,
// the model summarizing instead of rewriting) — rejected outright rather
// than trusted.
const WORD_DRIFT_TOLERANCE = 0.3;

function stripWrappingFence(text) {
  return text
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```\s*$/, "")
    .trim();
}

// Two passes: the site's default provider first, then whichever provider
// wasn't just used — but only if that other provider's API key is actually
// configured. Falls back to running the default provider twice (still
// worthwhile: a second independent high-temperature sample is a genuinely
// different rewrite, just without the cross-model benefit).
function resolvePassProviders() {
  const primary = env.llmProvider === "gemini" ? "gemini" : "openai";
  const other = primary === "gemini" ? "openai" : "gemini";
  const otherConfigured = other === "gemini" ? Boolean(env.geminiApiKey) : Boolean(env.openaiApiKey);
  return otherConfigured ? [primary, other] : [primary, primary];
}

async function rewriteSectionOnce({ heading, content, language, provider, isSecondPass, jobId }) {
  const prompt = `Section heading (context only — do not repeat it in your output): ${heading}
${language && language !== "English" ? `Write entirely in ${language} — do not translate any part of it to English.\n` : ""}${
    isSecondPass
      ? "This text has already been rewritten once. Push further in the same direction — restructure more sentences, don't just lightly touch up what's already here."
      : ""
  }
Original section content:
${content}

Return ONLY the rewritten section content.`;

  const maxTokens = Math.min(Math.max(Math.ceil(wordCount(content) * 3), 300), 6000);
  const raw = await completeText({
    system: HUMANIZE_SYSTEM_PROMPT,
    prompt,
    maxTokens,
    tier: "main",
    reasoningEffort: "low",
    // Higher than either provider's default (~1.0) on purpose — this
    // call's entire job is maximizing lexical/structural variance, unlike
    // normal drafting where a more predictable, consistent output wins.
    temperature: 1.25,
    provider,
    jobId,
    action: "humanize",
  });
  return stripWrappingFence(raw);
}

async function humanizeSection({ heading, content, language, passProviders, jobId }) {
  if (!content.trim()) {
    return { heading, content, applied: false };
  }

  const originalWords = wordCount(content);
  let current = content;
  let applied = false;

  for (let i = 0; i < passProviders.length; i++) {
    try {
      const rewritten = await rewriteSectionOnce({
        heading,
        content: current,
        language,
        provider: passProviders[i],
        isSecondPass: i > 0,
        jobId,
      });
      const words = wordCount(rewritten);
      const drift = originalWords > 0 ? Math.abs(words - originalWords) / originalWords : 0;
      if (!rewritten || drift > WORD_DRIFT_TOLERANCE) {
        console.warn(
          `[humanize ${jobId || "?"}] pass ${i + 1}/${passProviders.length} for "${heading}" rejected (word drift ${Math.round(drift * 100)}%) — keeping the previous version of this section.`
        );
        continue;
      }
      current = rewritten;
      applied = true;
    } catch (err) {
      console.warn(`[humanize ${jobId || "?"}] pass ${i + 1}/${passProviders.length} for "${heading}" failed (non-fatal): ${err.message}`);
    }
  }

  return { heading, content: current, applied };
}

/**
 * Rewrites every non-empty section of an already-validated draft,
 * independently and in parallel, up to two passes each (see
 * resolvePassProviders above). Citations are carried over from the input
 * draft completely untouched — this only ever rewrites section `content`
 * strings, never regenerates the citations array, so there's no risk of a
 * citation being dropped, reworded, or misattributed by the rewrite itself.
 * Returns `appliedCount`/`totalSections` alongside the rewritten draft so
 * the caller (pipeline.js) can tell whether the pass did anything at all,
 * not just whether it ran without throwing.
 */
export async function humanizeDraft({ draft, language, jobId = null }) {
  const passProviders = resolvePassProviders();

  const results = await Promise.all(
    draft.sections.map((section) => humanizeSection({ heading: section.heading, content: section.content, language, passProviders, jobId }))
  );

  const sections = results.map(({ heading, content }) => ({ heading, content }));

  return {
    sections,
    citations: draft.citations,
    total_word_count: sections.reduce((sum, s) => sum + wordCount(s.content || ""), 0),
    appliedCount: results.filter((r) => r.applied).length,
    totalSections: results.filter((r) => r.content.trim()).length,
  };
}
