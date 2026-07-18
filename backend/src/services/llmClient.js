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
 */
export async function completeText({ system, prompt, maxTokens = 4000, model }) {
  const openai = getClient();
  if (!openai) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Set it in backend/.env to enable style extraction and draft generation."
    );
  }

  const response = await openai.chat.completions.create({
    model: model || env.openaiModel,
    max_completion_tokens: maxTokens,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  });

  return response.choices[0]?.message?.content || "";
}
