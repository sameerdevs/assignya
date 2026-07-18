import OpenAI from "openai";
import { env } from "../config/env.js";

let client = null;

function getClient() {
  if (!env.openaiApiKey) return null;
  if (!client) client = new OpenAI({ apiKey: env.openaiApiKey });
  return client;
}

/**
 * Thin wrapper so callers don't touch the SDK directly. Throws if no API
 * key is configured, so callers (jobs) can mark themselves `failed` with a
 * clear error rather than silently producing placeholder content.
 *
 * `reasoningEffort` is only meaningful for reasoning-capable models (e.g.
 * GPT-5.5, which defaults to "medium"). Reasoning tokens are consumed from
 * the same maxTokens budget as visible output, invisibly — a tight
 * max_completion_tokens budget on a reasoning model can be entirely eaten by
 * hidden reasoning with ZERO visible text returned. For straightforward
 * prose drafting (not the kind of task that benefits from heavy reasoning),
 * pass a low effort level to leave the token budget for actual output.
 */
export async function completeText({ system, prompt, maxTokens = 4000, model, reasoningEffort }) {
  const openai = getClient();
  if (!openai) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Set it in backend/.env to enable style extraction and draft generation."
    );
  }

  const response = await openai.chat.completions.create({
    model: model || env.openaiModel,
    max_completion_tokens: maxTokens,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  });

  return response.choices[0]?.message?.content || "";
}
