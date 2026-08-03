import express from "express";
import cors from "cors";
import path from "node:path";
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
import { startGenerationWorker } from "./workers/generationWorker.js";
import { startHumanizeWorker } from "./workers/humanizeWorker.js";
import { startBillingWorker, scheduleMonthlyRollover } from "./workers/billingWorker.js";

const app = express();

app.use(
  cors({
    origin: env.frontendUrls.length > 0 ? env.frontendUrls : true,
  })
);
app.use(preLaunchGate);

// Mounted with a raw body parser and BEFORE express.json() below — Stripe's
// webhook signature check needs the exact raw request bytes, which
// express.json() would already have consumed (and reserialized, changing
// the bytes) if this route came after it.
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeWebhookRouter);

app.use(express.json({ limit: "2mb" }));
app.use("/files", express.static(path.resolve("output")));

app.get("/health", (req, res) => res.json({ ok: true }));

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
  console.log(`Draft Assistant API listening on port ${env.port}`);
});

if (env.runWorkerInline) {
  console.log("RUN_WORKER_INLINE=true — starting the generation, humanize, and billing workers in this process.");
  startGenerationWorker();
  startHumanizeWorker();
  startBillingWorker();
  scheduleMonthlyRollover();
}
