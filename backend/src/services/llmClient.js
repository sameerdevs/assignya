import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

let client = null;

function getClient() {
  if (!env.anthropicApiKey) return null;
  if (!client) client = new Anthropic({ apiKey: env.anthropicApiKey });
  return client;
}

/**
 * Thin wrapper so callers don't touch the SDK directly. Throws if no API
 * key is configured, so callers (jobs) can mark themselves `failed` with a
 * clear error rather than silently producing placeholder content.
 */
export async function completeText({ system, prompt, maxTokens = 4000 }) {
  const anthropic = getClient();
  if (!anthropic) {
    throw new Error(
      "ANTHROPIC_API_KEY is not configured. Set it in backend/.env to enable style extraction and draft generation."
    );
  }

  const response = await anthropic.messages.create({
    model: env.anthropicModel,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: prompt }],
  });

  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}
