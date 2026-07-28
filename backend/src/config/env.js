import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: process.env.PORT || 4000,
  jwtSecret: process.env.JWT_SECRET || "dev-secret-do-not-use-in-prod",
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  // Which LLM provider drives generation. Swapping this (plus the matching
  // API key) is the whole mechanism for comparing providers — no other code
  // needs to change, since callers ask for a "tier" (main/planning), not a
  // raw model string. See llmClient.js.
  llmProvider: (process.env.LLM_PROVIDER || "openai").toLowerCase(),

  openaiApiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL || "gpt-5.5",
  // Cheaper/faster model for planning steps (outline, formatting-spec
  // extraction) where prose quality doesn't matter — the main model is
  // reserved for actual section drafting, where it does.
  openaiPlanningModel: process.env.OPENAI_PLANNING_MODEL || "gpt-4o-mini",
  // web_search_options is only accepted by OpenAI's dedicated search-preview
  // models — general chat models (including the ones above) reject it with
  // a 400. Only used for generation/sourceCitations.js's webSearch calls.
  openaiSearchModel: process.env.OPENAI_SEARCH_MODEL || "gpt-4o-mini-search-preview",

  geminiApiKey: process.env.GEMINI_API_KEY,
  // "preview" models can have tighter rate limits than stable releases —
  // fine for comparing output quality, worth revisiting before relying on
  // it for real traffic.
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.1-pro-preview",
  geminiPlanningModel: process.env.GEMINI_PLANNING_MODEL || "gemini-3.5-flash",

  libreofficePath: process.env.LIBREOFFICE_PATH || "soffice",
  // Comma-separated list of allowed frontend origins for CORS (e.g. your
  // Netlify URL). Falls back to reflecting any origin in local dev.
  frontendUrls: (process.env.FRONTEND_URL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  // When true, the API process also drains the generation queue in-process
  // instead of relying on a separate worker service. Used on hosts (e.g.
  // Render's free tier) that don't support a standalone background worker.
  runWorkerInline: process.env.RUN_WORKER_INLINE === "true",

  // Blanket HTTP Basic Auth gate for the whole API while pre-launch — see
  // middleware/preLaunchGate.js. Unset in any environment = gate disabled.
  preLaunchGateUsername: process.env.PRE_LAUNCH_GATE_USERNAME || "assignya-preview",
  preLaunchGatePassword: process.env.PRE_LAUNCH_GATE_PASSWORD || null,
};
