import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: process.env.PORT || 4000,
  jwtSecret: process.env.JWT_SECRET || "dev-secret-do-not-use-in-prod",
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  openaiApiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL || "gpt-5.5",
  // Cheaper/faster model for planning steps (outline, formatting-spec
  // extraction) where prose quality doesn't matter — the main model is
  // reserved for actual section drafting, where it does.
  openaiPlanningModel: process.env.OPENAI_PLANNING_MODEL || "gpt-4o-mini",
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
};
