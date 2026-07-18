import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

// Draft generation asks for up to ~8-12k output tokens (see
// draftGeneration.js) — a preview-tier model genuinely takes well over 30s
// to produce that much prose, so the timeout has to cover the largest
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
function resolveModel(tier) {
  if (env.llmProvider === "gemini") {
    return tier === "planning" ? env.geminiPlanningModel : env.geminiModel;
  }
  return tier === "planning" ? env.openaiPlanningModel : env.openaiModel;
}

async function completeWithOpenAI({ system, prompt, maxTokens, model, reasoningEffort }) {
  const openai = getOpenAIClient();
  if (!openai) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Set it in backend/.env to enable style extraction and draft generation."
    );
  }

  // GPT-5.5 (and other reasoning-capable models) spend part of
  // max_completion_tokens on hidden reasoning tokens before producing
  // visible output — reasoning_effort keeps that in check for
  // straightforward drafting tasks. See draftGeneration.js for the fuller
  // explanation and the empty-response retry that backstops this.
  const response = await openai.chat.completions.create({
    model,
    max_completion_tokens: maxTokens,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  });

  return response.choices[0]?.message?.content || "";
}

async function completeWithGemini({ system, prompt, maxTokens, model, reasoningEffort }) {
  const gemini = getGeminiClient();
  if (!gemini) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Set it in backend/.env to use the Gemini provider."
    );
  }

  // Gemini's equivalent of a low reasoning-effort request is disabling its
  // "thinking" budget outright for tasks that don't need multi-step
  // reasoning — same intent as reasoning_effort on the OpenAI side.
  const lowEffort = reasoningEffort === "low" || reasoningEffort === "minimal";

  const response = await withTimeout(
    gemini.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: system,
        maxOutputTokens: maxTokens,
        ...(lowEffort ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    }),
    "Gemini request"
  );

  return response.text || "";
}

/**
 * Thin wrapper so callers don't touch either SDK directly. Throws if the
 * active provider's API key isn't configured, so callers (jobs) can mark
 * themselves `failed` with a clear error rather than silently producing
 * placeholder content.
 */
export async function completeText({ system, prompt, maxTokens = 4000, tier = "main", reasoningEffort }) {
  const model = resolveModel(tier);
  if (env.llmProvider === "gemini") {
    return completeWithGemini({ system, prompt, maxTokens, model, reasoningEffort });
  }
  return completeWithOpenAI({ system, prompt, maxTokens, model, reasoningEffort });
}
