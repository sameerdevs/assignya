import { connection } from "../services/queue.js";
import { getPlan } from "../config/plans.js";

// Fixed-window rate limiting backed by the Redis instance the job queue
// already uses. Deliberately not a new npm dependency: this is ~40 lines of
// INCR/PEXPIRE, and adding a package (plus its transitive tree) to a
// codebase whose audit just flagged a critical advisory chain is a poor
// trade. Being in Redis rather than in-process also means the limit still
// holds if the API ever runs more than one instance.
//
// Fails OPEN on a Redis error, with a loud log. Redis being down already
// means generation is broken (BullMQ can't enqueue), so failing closed here
// would convert a queue outage into a total outage without protecting
// anything that still works.

const DEFAULT_MESSAGE = "Too many requests. Please slow down and try again shortly.";

/**
 * @param {object}          options
 * @param {string}          options.bucket    Namespace, so two limiters never share a counter.
 * @param {number|function} options.limit     Max requests per window. A function
 *                                            (req => number) lets the cap scale with
 *                                            the caller's plan — see planLimit below.
 * @param {number}          options.windowMs  Window length in milliseconds.
 * @param {function}        [options.key]     req => string. Defaults to authenticated
 *                                            user id when present, else client IP.
 * @param {string}          [options.message] Body returned on 429.
 */
export function rateLimit({ bucket, limit, windowMs, key, message = DEFAULT_MESSAGE }) {
  const resolveKey =
    key ||
    ((req) => (req.userId ? `u:${req.userId}` : `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`));
  const resolveLimit = typeof limit === "function" ? limit : () => limit;

  return async function rateLimitMiddleware(req, res, next) {
    let redisKey;
    try {
      const limit = resolveLimit(req);
      // Window start is folded into the key so each window gets a fresh
      // counter and old ones expire on their own.
      const window = Math.floor(Date.now() / windowMs);
      redisKey = `rl:${bucket}:${resolveKey(req)}:${window}`;

      const count = await connection.incr(redisKey);
      if (count === 1) {
        await connection.pexpire(redisKey, windowMs);
      } else if (count === 2) {
        // Defensive: if the process died between the INCR and PEXPIRE above
        // on the very first request, this key would otherwise never expire.
        const ttl = await connection.pttl(redisKey);
        if (ttl < 0) await connection.pexpire(redisKey, windowMs);
      }

      const remaining = Math.max(0, limit - count);
      res.setHeader("RateLimit-Limit", limit);
      res.setHeader("RateLimit-Remaining", remaining);

      if (count > limit) {
        const retryAfterSec = Math.ceil(windowMs / 1000);
        res.setHeader("Retry-After", retryAfterSec);
        return res.status(429).json({ error: message, retryAfterSeconds: retryAfterSec });
      }

      return next();
    } catch (err) {
      console.error(`[rateLimit:${bucket}] Redis error, allowing request through:`, err.message);
      return next();
    }
  };
}

// ---------------------------------------------------------------------------
// Shared limiter instances.
//
// The tiers below are graded by what abuse actually costs *us*, which is not
// the same as what a generic "5 attempts per 15 minutes on login" rule
// assumes. Brute-forcing a login costs a bcrypt comparison; hammering an LLM
// endpoint costs provider tokens per call. The expensive ones are therefore
// limited far more aggressively than the auth ones.
// ---------------------------------------------------------------------------

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// Credential endpoints — per IP, since there's no authenticated user yet.
export const loginLimiter = rateLimit({
  bucket: "login",
  limit: 10,
  windowMs: 15 * MINUTE,
  message: "Too many sign-in attempts. Please wait 15 minutes and try again.",
});

export const signupLimiter = rateLimit({
  bucket: "signup",
  limit: 5,
  windowMs: HOUR,
  message: "Too many accounts created from this network. Please try again later.",
});

// Password reset sends real email through Resend. Unthrottled, this is both
// a bill and a way to get your sending domain flagged for spam.
export const passwordResetLimiter = rateLimit({
  bucket: "pwreset",
  limit: 5,
  windowMs: HOUR,
  message: "Too many password reset requests. Please try again in an hour.",
});

// Public, unauthenticated, writes to the DB and sends mail.
export const contactLimiter = rateLimit({
  bucket: "contact",
  limit: 5,
  windowMs: HOUR,
  message: "Too many messages sent. Please try again in an hour.",
});

export const newsletterLimiter = rateLimit({
  bucket: "newsletter",
  limit: 10,
  windowMs: HOUR,
});

// --- LLM endpoints: these are the ones that spend money per call. ---
//
// These caps are about *velocity*, not spend. Total spend is already bounded
// by the word quota (services/usageLedger.js), which for every tier binds
// long before these do under normal use. What these stop is a script, or one
// account monopolising the shared generation worker.
//
// They scale with the plan for the obvious reason: a Max customer paying for
// 200,000 words a month shouldn't be throttled at the same rate as a free
// account, especially since regenerations draw on the same bucket and a
// paying user iterating on one essay can legitimately be busy.

// Reads the per-hour cap for the caller's tier from config/plans.js.
// req.userPlanId is set by requireAuth from a query it already runs.
function planLimit(feature, fallback) {
  return (req) => getPlan(req.userPlanId).features[feature] ?? fallback;
}

// Full draft generation — the single most expensive operation in the product.
export const generationLimiter = rateLimit({
  bucket: "generate",
  limit: planLimit("draftsPerHour", 5),
  windowMs: HOUR,
  message: "You've started a lot of drafts in a short time. Please wait a while before starting another.",
});

// Outline options: cheap per call but previously free and unmetered, which
// made it the lowest-effort way to burn tokens at scale.
export const outlineLimiter = rateLimit({
  bucket: "outline",
  limit: planLimit("outlinesPerHour", 10),
  windowMs: HOUR,
  message: "Too many outline requests. Please wait a while before generating more options.",
});

// Section rewrite sends the entire draft as prompt context on every call.
export const sectionRewriteLimiter = rateLimit({
  bucket: "rewrite",
  limit: planLimit("rewritesPerHour", 10),
  windowMs: HOUR,
  message: "Too many section rewrites. Please wait a while before trying again.",
});

// Each humanize is N requests to a paid third-party API.
export const humanizeLimiter = rateLimit({
  bucket: "humanize",
  limit: planLimit("humanizesPerHour", 3),
  windowMs: HOUR,
  message: "Too many humanize requests. Please wait a while before trying again.",
});

// Style extraction. Small per call, but it's an LLM round trip and it sits
// in the onboarding path (the post-signup writing-sample prompt), so it's
// reachable by every account. Limited rather than charged against the word
// quota: billing someone for setting up their own profile would be a hostile
// way to open the product.
export const styleExtractionLimiter = rateLimit({
  bucket: "style-extract",
  limit: 15,
  windowMs: HOUR,
  message: "Too many writing-sample updates. Please wait a while before trying again.",
});

// Rendering a docx/PDF spawns LibreOffice — CPU-bound, and on a small
// instance a handful of concurrent conversions is enough to stall the API.
export const exportLimiter = rateLimit({
  bucket: "export",
  limit: 30,
  windowMs: HOUR,
});

// Catch-all backstop across the whole authenticated API, so an endpoint
// nobody thought to limit individually still can't be hammered.
export const globalApiLimiter = rateLimit({
  bucket: "api",
  limit: 600,
  windowMs: 15 * MINUTE,
});
