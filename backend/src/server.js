import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { authRouter } from "./routes/auth.js";
import { accountRouter } from "./routes/account.js";
import { generationRouter } from "./routes/generation.js";
import { reviewRouter } from "./routes/review.js";
import { exportRouter } from "./routes/export.js";
import { contactRouter } from "./routes/contact.js";
import { adminRouter } from "./routes/admin.js";
import { newsletterRouter } from "./routes/newsletter.js";
import { stripeWebhookRouter } from "./routes/stripeWebhook.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { preLaunchGate } from "./middleware/preLaunchGate.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { globalApiLimiter } from "./middleware/rateLimit.js";
import { startGenerationWorker } from "./workers/generationWorker.js";
import { startHumanizeWorker } from "./workers/humanizeWorker.js";
import { startBillingWorker, scheduleMonthlyRollover, scheduleReferralExpirySweep } from "./workers/billingWorker.js";

const app = express();

// Render terminates TLS and proxies to this process, so without this every
// request looks like it came from the proxy's IP — which would make each
// per-IP rate limit a single shared bucket for the entire internet. Set to
// 1 (trust exactly one hop) rather than `true`, which would let a client
// spoof its own address by sending an X-Forwarded-For header.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(securityHeaders);

app.use(
  cors({
    // env.js now requires FRONTEND_URL in production, so this can never
    // silently degrade to reflecting any origin the way `origin: true` did
    // when the variable was missing.
    origin: env.frontendUrls,
  })
);
app.use(preLaunchGate);

// Mounted with a raw body parser and BEFORE express.json() below — Stripe's
// webhook signature check needs the exact raw request bytes, which
// express.json() would already have consumed (and reserialized, changing
// the bytes) if this route came after it.
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeWebhookRouter);

app.use(express.json({ limit: "2mb" }));

// NOTE: there is deliberately no `express.static` mount for the output/
// directory here. Rendered documents are served only through the
// authenticated, ownership-checked GET /api/export/:id/download route.
// A static mount served every student's finished assignment to anyone who
// had (or guessed, or was forwarded) the URL.

app.get("/health", (req, res) => res.json({ ok: true }));

// Backstop across the whole API, on top of the per-endpoint limiters. An
// endpoint nobody thought to limit individually still can't be hammered.
app.use("/api", globalApiLimiter);

app.use("/api/auth", authRouter);
app.use("/api/account", accountRouter);
app.use("/api/jobs", generationRouter);
app.use("/api/jobs", reviewRouter); // PATCH/regenerate-section share the /jobs/:id namespace
app.use("/api/export", exportRouter);
app.use("/api/contact", contactRouter);
app.use("/api/admin", adminRouter);
app.use("/api/newsletter", newsletterRouter);

app.use(errorHandler);

app.listen(env.port, () => {
  console.log(`Draft Assistant API listening on port ${env.port} (${env.nodeEnv})`);
});

if (env.runWorkerInline) {
  console.log("RUN_WORKER_INLINE=true — starting the generation, humanize, and billing workers in this process.");
  startGenerationWorker();
  startHumanizeWorker();
  startBillingWorker();
  scheduleMonthlyRollover();
  scheduleReferralExpirySweep();
}
