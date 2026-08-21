import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";
const isProduction = nodeEnv === "production";

// Secrets that must never fall back to a default in production. The old
// `process.env.JWT_SECRET || "dev-secret-do-not-use-in-prod"` meant a
// deploy that lost its env var (a typo, a fresh service, a worker started
// without the API's config) still booted happily — and every JWT it issued
// was forgeable by anyone who'd read this file on GitHub. Failing to boot
// is dramatically better than silently authenticating strangers.
function requiredInProduction(name, value, { fallback = null } = {}) {
  if (value) return value;
  if (isProduction) {
    throw new Error(
      `${name} is not set. Refusing to start in production without it — see backend/.env.example.`
    );
  }
  console.warn(`[env] ${name} is unset; using an insecure development fallback. Never do this in production.`);
  return fallback;
}

export const env = {
  nodeEnv,
  isProduction,
  port: process.env.PORT || 4000,
  jwtSecret: requiredInProduction("JWT_SECRET", process.env.JWT_SECRET, {
    fallback: "dev-secret-do-not-use-in-prod",
  }),
  databaseUrl: requiredInProduction("DATABASE_URL", process.env.DATABASE_URL),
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
  // Flash tier, not the Pro preview model — Pro costs ~40% more per output
  // token and is noticeably slower, which was directly responsible for a
  // real 120s request timeout during drafting. Flash is measurably cheaper
  // and faster while still producing usable long-form drafts (it was
  // already trusted as the fallback below before this became the default).
  geminiModel: process.env.GEMINI_MODEL || "gemini-flash-latest",
  geminiPlanningModel: process.env.GEMINI_PLANNING_MODEL || "gemini-3.5-flash",
  // A different, stable model to fall back to (once, after the primary
  // model's own retries are exhausted) so a capacity blip on the primary
  // doesn't fail the whole request — see llmClient.js. Must never equal
  // geminiModel above (llmClient.js skips the fallback attempt if it does).
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash",

  libreofficePath: process.env.LIBREOFFICE_PATH || "soffice",
  // Comma-separated list of allowed frontend origins for CORS (e.g. your
  // Vercel URL). Previously an empty value made server.js pass
  // `origin: true` to the cors middleware, which reflects *whatever origin
  // asked* — so a typo'd or missing FRONTEND_URL silently turned the API
  // into an open-CORS endpoint rather than failing visibly. In production
  // it's now required; in dev it defaults to the Vite dev server only.
  frontendUrls: (
    requiredInProduction("FRONTEND_URL", process.env.FRONTEND_URL, {
      fallback: "http://localhost:5173",
    }) || ""
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  // Base URL used to build links that get emailed out (password reset).
  // Falls back to the first allowed frontend origin, then localhost for dev.
  appUrl: (
    process.env.APP_URL ||
    (process.env.FRONTEND_URL || "").split(",")[0] ||
    "http://localhost:5173"
  ).trim(),
  // When true, the API process also drains the generation queue in-process
  // instead of relying on a separate worker service. Used on hosts (e.g.
  // Render's free tier) that don't support a standalone background worker.
  runWorkerInline: process.env.RUN_WORKER_INLINE === "true",

  // Blanket shared-password gate for the whole API while pre-launch — see
  // middleware/preLaunchGate.js. Unset in any environment = gate disabled.
  preLaunchGatePassword: process.env.PRE_LAUNCH_GATE_PASSWORD || null,

  // Outbound email (contact form, password reset) via Resend's HTTP API —
  // see services/email.js. RESEND_API_KEY unset disables sending entirely
  // (best-effort, never blocks the calling request). RESEND_FROM must be a
  // verified sender/domain in the Resend dashboard.
  resendApiKey: process.env.RESEND_API_KEY || null,
  resendFrom: process.env.RESEND_FROM || "Assignya <onboarding@resend.dev>",
  contactEmailTo: process.env.CONTACT_EMAIL_TO || "contact@assignya.com",

  // External "Assignya Humanizer" API — actually Rephrasy's humanizer API
  // (https://www.rephrasy.ai/api-solution) under the hood. Rewrites the
  // reviewed draft to read more naturally / score lower on AI-detection
  // tools before export. The "Use Humanizer & Export" button is only wired
  // up once both of these are set — see services/humanizerApi.js.
  humanizerApiUrl: process.env.HUMANIZER_API_URL || "https://v2-humanizer.rephrasy.ai/api/",
  humanizerApiKey: process.env.HUMANIZER_API_KEY || null,

  // "Sign in with Google" (routes/auth.js's POST /auth/google). Only the
  // client id is needed: the frontend gets an ID token from Google directly
  // and we verify its signature against Google's public keys, so there is no
  // authorization-code exchange and therefore no client secret to keep. Unset
  // = the feature is simply off, and the button doesn't render.
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,

  // Comma-separated allowlist of user emails permitted to read the
  // /api/admin/token-usage endpoint (see routes/admin.js) — business/cost
  // data, not something every signed-in student should see. Empty means
  // nobody can access it (fails closed).
  adminEmails: (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),

  // Stripe billing — see services/stripe.js, routes/stripeWebhook.js.
  // stripeWebhookSecret is only known once the webhook endpoint is
  // registered (dashboard or `stripe listen` for local dev), so it's set
  // separately from the secret key.
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || null,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || null,
  // One recurring Price ID per paid tier (see config/plans.js's id field) —
  // created by scripts/createStripeProducts.js, then pasted into env.
  stripePriceIds: {
    starter: process.env.STRIPE_PRICE_STARTER || null,
    pro: process.env.STRIPE_PRICE_PRO || null,
    max: process.env.STRIPE_PRICE_MAX || null,
  },
};
