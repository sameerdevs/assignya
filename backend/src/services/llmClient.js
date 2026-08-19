import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { pool } from "../db/pool.js";

// Real token usage from every provider response, so pricing/word-cap
// decisions can be based on actual bills instead of estimates. Logging
// failures are swallowed — a DB hiccup must never break generation.
async function logTokenUsage({ jobId, action, provider, model, usage }) {
  if (!usage) return;
  try {
    await pool.query(
      `INSERT INTO token_logs (job_id, action, provider, model, input_tokens, output_tokens, total_tokens)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [jobId || null, action || "unknown", provider, model, usage.input || 0, usage.output || 0, usage.total || 0]
    );
  } catch (err) {
    console.warn(`Failed to log token usage (${provider}/${model}, action=${action}):`, err.message);
  }
}

// Draft generation asks for up to ~8-12k output tokens (see
// generation/generate.js) — a preview-tier model genuinely takes well over
// 30s to produce that much prose, so the timeout has to cover the largest
// legitimate call, not just the small style-extraction one (~500 tokens).
const REQUEST_TIMEOUT_MS = 120000;

// Neither SDK call below is guaranteed to reject on a stalled connection
// (bad key, rate limiting, network flakiness) — without this, a stuck
// request hangs the caller (e.g. signup) forever instead of surfacing an
// error the UI can show.
function withTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${REQUEST_TIMEOUT_MS / 1000}s`)),
      REQUEST_TIMEOUT_MS
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Transient provider errors — model temporarily overloaded, rate-limited,
// a momentary gateway hiccup, or a stalled/slow request timing out — are
// worth a couple of quick retries instead of failing the whole generation
// job outright, since they usually clear on the next attempt. Anything else
// (bad API key, invalid request) fails immediately since retrying won't help.
//
// Timeouts were NOT matched here previously — withTimeout()'s own "timed
// out after Ns" message doesn't contain any of "overloaded"/"rate limit"/
// etc., and a timeout Error has no .status/.code — so a slow request (which
// on a long draft is one of the single most common failure modes) got zero
// retries and skipped the Gemini fallback-model path entirely, failing the
// whole job outright after the customer had already waited the full
// REQUEST_TIMEOUT_MS. This was the actual cause behind most of the generic
// "Something interrupted the generation process" failures users were seeing.
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const RETRYABLE_MESSAGE_PATTERN = /UNAVAILABLE|overloaded|high demand|rate.?limit|timed out|timeout|ECONNRESET|ETIMEDOUT|ECONNABORTED/i;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;

function isRetryableError(err) {
  const status = err.status || err.code;
  if (RETRYABLE_STATUS_CODES.has(Number(status))) return true;
  return RETRYABLE_MESSAGE_PATTERN.test(err.message || "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(fn, label) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_RETRIES || !isRetryableError(err)) throw err;
      console.warn(
        `${label} failed with a transient error (attempt ${attempt}/${MAX_RETRIES}): ${err.message} — retrying in ${RETRY_DELAY_MS}ms.`
      );
      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
  throw lastErr;
}

let openaiClient = null;
function getOpenAIClient() {
  if (!env.openaiApiKey) return null;
  if (!openaiClient) openaiClient = new OpenAI({ apiKey: env.openaiApiKey, timeout: REQUEST_TIMEOUT_MS });
  return openaiClient;
}

let geminiClient = null;
function getGeminiClient() {
  if (!env.geminiApiKey) return null;
  if (!geminiClient) geminiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  return geminiClient;
}

// Callers ask for a "tier" (main prose vs cheap planning), never a raw model
// string — this is what lets LLM_PROVIDER be swapped in one place (env.js)
// to compare OpenAI vs Gemini output without touching any calling code.
// `provider` defaults to that site-wide setting but can be overridden per
// call (see generation/humanize.js, which deliberately routes its two
// rewrite passes through different providers when both are configured).
// `webSearch` overrides tier entirely on the OpenAI side: web_search_options
// is only accepted by dedicated search-preview models, not the general chat
// models used for tier: "main"/"planning" — Gemini has no such restriction,
// googleSearch works on whatever model was already going to be used.
function resolveModel(tier, webSearch, provider) {
  if (provider === "gemini") {
    return tier === "planning" ? env.geminiPlanningModel : env.geminiModel;
  }
  if (webSearch) return env.openaiSearchModel;
  return tier === "planning" ? env.openaiPlanningModel : env.openaiModel;
}

// Pulls URL citations out of a web-search-augmented OpenAI response. Chat
// Completions' `web_search_options` (unlike the separate Responses API)
// doesn't return structured annotations — the model just cites URLs in its
// own prose — so this is a best-effort text scrape, not a guaranteed
// structural extraction the way the Gemini path below is. Deliberately kept
// simple: source of truth for "is this a real source" is still the URL
// itself being resolvable, which sourceCitations.js's caller is responsible
// for treating as weaker evidence than Gemini's grounding metadata.
function extractOpenAICitations(text) {
  const urls = text.match(/https?:\/\/[^\s)\]"'<>]+/g) || [];
  return [...new Set(urls)].map((url) => ({ url, title: null }));
}

async function completeWithOpenAI({ system, prompt, maxTokens, model, reasoningEffort, jsonMode, schema, webSearch, temperature, jobId, action }) {
  const openai = getOpenAIClient();
  if (!openai) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Set it in backend/.env to enable style extraction and draft generation."
    );
  }

  // GPT-5.5 (and other reasoning-capable models) spend part of
  // max_completion_tokens on hidden reasoning tokens before producing
  // visible output — reasoning_effort keeps that in check for
  // straightforward drafting tasks. See generation/generate.js for the
  // fuller explanation and the empty-response retry that backstops this.
  const response = await openai.chat.completions.create({
    model,
    max_completion_tokens: maxTokens,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    ...(typeof temperature === "number" ? { temperature } : {}),
    ...(schema ? { response_format: schema } : jsonMode ? { response_format: { type: "json_object" } } : {}),
    ...(webSearch ? { web_search_options: { search_context_size: "medium" } } : {}),
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  });

  const text = response.choices[0]?.message?.content || "";
  await logTokenUsage({
    jobId,
    action,
    provider: "openai",
    model,
    usage: response.usage
      ? { input: response.usage.prompt_tokens, output: response.usage.completion_tokens, total: response.usage.total_tokens }
      : null,
  });
  if (webSearch) {
    return { text, citations: extractOpenAICitations(text) };
  }
  return text;
}

async function completeWithGemini({ system, prompt, maxTokens, model, reasoningEffort, jsonMode, schema, webSearch, temperature, jobId, action }) {
  const gemini = getGeminiClient();
  if (!gemini) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Set it in backend/.env to use the Gemini provider."
    );
  }

  // Gemini's equivalent of a low reasoning-effort request is disabling its
  // "thinking" budget outright for tasks that don't need multi-step
  // reasoning — same intent as reasoning_effort on the OpenAI side. Gemini 3
  // models mandate thinking mode and reject thinkingBudget: 0 outright
  // ("Budget 0 is invalid. This model only works in thinking mode."), so
  // the disable-thinking path only applies to pre-3.x models. "-latest"
  // aliases (e.g. gemini-flash-latest) don't literally start with
  // "gemini-3" but currently resolve server-side to a 3.x-generation model
  // that mandates thinking too — a real 400 INVALID_ARGUMENT was hit in
  // production from missing this, since the alias string alone doesn't
  // reveal which generation it currently points to.
  const isGemini3 = model.startsWith("gemini-3") || model.endsWith("-latest");
  const lowEffort = (reasoningEffort === "low" || reasoningEffort === "minimal") && !isGemini3;

  // Gemini 3 can't turn thinking off, but a small explicit budget keeps it
  // from burning an unpredictable chunk of tokens on hidden reasoning before
  // ever writing the visible response — the exact failure mode that used to
  // hit GPT-5.5 (reasoning tokens ate the budget, response truncated empty).
  // Thinking tokens count against maxOutputTokens on Gemini, so the visible
  // content budget the caller asked for needs that reserved on top, not out
  // of it. 512, then 2048, both turned out too tight — thinkingBudget is
  // advisory, not a hard cap, on this preview model: observed
  // thoughtsTokenCount regularly ran 2800-4200+ even with budget: 2048
  // configured. When thinking overruns the reserved budget it eats into the
  // visible-content budget, truncates the JSON mid-output, and triggers
  // requestStructured's retry loop, which redoes the ENTIRE call. A few
  // thousand extra reserved tokens here is far cheaper than paying for a
  // whole retried generation.
  const geminiThinkingBudget =
    isGemini3 && (reasoningEffort === "low" || reasoningEffort === "minimal") ? 6144 : null;

  const response = await withTimeout(
    gemini.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: system,
        maxOutputTokens: geminiThinkingBudget ? maxTokens + geminiThinkingBudget : maxTokens,
        ...(typeof temperature === "number" ? { temperature } : {}),
        // Constrains decoding to always produce syntactically valid JSON —
        // Gemini (Flash especially) otherwise occasionally emits an
        // unescaped quote/newline inside a string value that a free-text
        // JSON.parse chokes on. This eliminates that failure class instead
        // of hoping a stricter prompt fixes it. `schema` additionally
        // constrains the actual shape, not just "is valid JSON".
        ...(schema
          ? { responseMimeType: "application/json", responseSchema: schema }
          : jsonMode
            ? { responseMimeType: "application/json" }
            : {}),
        ...(webSearch ? { tools: [{ googleSearch: {} }] } : {}),
        ...(lowEffort ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        ...(geminiThinkingBudget ? { thinkingConfig: { thinkingBudget: geminiThinkingBudget } } : {}),
      },
    }),
    "Gemini request"
  );

  const text = response.text || "";
  const usageMeta = response.usageMetadata;
  await logTokenUsage({
    jobId,
    action,
    provider: "gemini",
    model,
    usage: usageMeta
      ? { input: usageMeta.promptTokenCount, output: usageMeta.candidatesTokenCount, total: usageMeta.totalTokenCount }
      : null,
  });
  if (webSearch) {
    // Structural, provider-verified source list — each chunk is a page
    // Gemini actually retrieved, unlike the OpenAI path's text-scraped URLs.
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const citations = chunks
      .filter((c) => c.web?.uri)
      .map((c) => ({ url: c.web.uri, title: c.web.title || null }));
    return { text, citations };
  }
  return text;
}

/**
 * Thin wrapper so callers don't touch either SDK directly. Throws if the
 * active provider's API key isn't configured, so callers (jobs) can mark
 * themselves `failed` with a clear error rather than silently producing
 * placeholder content.
 *
 * - `jsonMode: true` asks the provider to constrain decoding to valid JSON
 *   (any shape) rather than relying on the model to freeform its way to
 *   syntactically correct output.
 * - `schema` (from generation/schema.js's toOpenAISchema()/toGeminiSchema())
 *   goes further and constrains the actual output shape, not just validity —
 *   pass one or the other, not both; `schema` takes precedence if both are set.
 * - `webSearch: true` enables each provider's built-in web search/grounding
 *   tool and changes the return value from a plain string to
 *   `{ text, citations: [{ url, title }] }`. Only meant for
 *   generation/sourceCitations.js — combining this with `schema` in the same
 *   call isn't something either provider's docs confirm works reliably, so
 *   source-gathering and structured content generation are kept as separate
 *   calls rather than combined here.
 * - `jobId`/`action` are optional labels persisted alongside the provider's
 *   real token usage (see logTokenUsage above) — `jobId` is null for calls
 *   that happen before a generation_jobs row exists (style extraction,
 *   outline options).
 * - `temperature` is passed straight through to the provider when set
 *   (both SDKs default to a middling ~1.0 if omitted) — left unset for
 *   normal drafting, where consistency matters more, but raised for
 *   generation/humanize.js's rewrite pass, where more lexical/structural
 *   variance is the entire point.
 * - `provider` overrides which provider handles this specific call
 *   ("openai" | "gemini"), defaulting to the site-wide LLM_PROVIDER
 *   setting. Only meaningful when the non-default provider's API key is
 *   actually configured — callers that override this are responsible for
 *   checking that first (see generation/humanize.js).
 */
export async function completeText({
  system,
  prompt,
  maxTokens = 4000,
  tier = "main",
  reasoningEffort,
  jsonMode = false,
  schema,
  webSearch = false,
  temperature,
  provider = env.llmProvider,
  jobId = null,
  action = "unknown",
}) {
  const model = resolveModel(tier, webSearch, provider);
  const label = `${provider} request (${model})`;
  if (provider === "gemini") {
    try {
      return await withRetry(
        () => completeWithGemini({ system, prompt, maxTokens, model, reasoningEffort, jsonMode, schema, webSearch, temperature, jobId, action }),
        label
      );
    } catch (err) {
      // The primary Gemini model (often a preview release) exhausted its own
      // retries against a genuine capacity problem — one more attempt on a
      // stable, less demand-constrained model before failing the request
      // outright. Skipped if the primary model already *is* the fallback, or
      // the error wasn't a capacity/transient one to begin with (e.g. a bad
      // API key retrying would never fix).
      if (!isRetryableError(err) || model === env.geminiFallbackModel) throw err;
      console.warn(`${label} exhausted retries (${err.message}) — falling back to ${env.geminiFallbackModel}.`);
      return withRetry(
        () =>
          completeWithGemini({
            system,
            prompt,
            maxTokens,
            model: env.geminiFallbackModel,
            reasoningEffort,
            jsonMode,
            schema,
            webSearch,
            temperature,
            jobId,
            action,
          }),
        `${provider} request (${env.geminiFallbackModel}, fallback)`
      );
    }
  }
  return withRetry(
    () => completeWithOpenAI({ system, prompt, maxTokens, model, reasoningEffort, jsonMode, schema, webSearch, temperature, jobId, action }),
    label
  );
}
