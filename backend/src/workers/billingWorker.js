import { Worker } from "bullmq";
import { pathToFileURL } from "node:url";
import { connection, billingQueue, BILLING_QUEUE_NAME } from "../services/queue.js";
import { applyMonthlyRollover } from "../services/wordRollover.js";
import { expirePastDeadlineReferrals } from "../services/referrals.js";

const MONTHLY_ROLLOVER_JOB = "monthly-rollover";
const REFERRAL_EXPIRY_SWEEP_JOB = "referral-expiry-sweep";

async function processJob(job) {
  if (job.name === MONTHLY_ROLLOVER_JOB) {
    await applyMonthlyRollover();
  } else if (job.name === REFERRAL_EXPIRY_SWEEP_JOB) {
    await expirePastDeadlineReferrals();
  }
}

// BullMQ dedupes a repeatable job by its `repeat` config (cron pattern +
// jobId), so calling this on every server start is safe — it won't create
// duplicate schedules. Runs at midnight on the 1st of each month: whatever
// a Max-plan account didn't use of last month's quota rolls into
// extra_words_balance (see wordRollover.js), capped at one month's worth.
export function scheduleMonthlyRollover() {
  return billingQueue.add(
    MONTHLY_ROLLOVER_JOB,
    {},
    { repeat: { pattern: "0 0 1 * *" }, jobId: MONTHLY_ROLLOVER_JOB }
  );
}

// Runs daily at 03:00 — a friend who hasn't bought a paid plan within 30
// days of signing up stops being eligible to convert (see
// services/referrals.js's expirePastDeadlineReferrals).
export function scheduleReferralExpirySweep() {
  return billingQueue.add(
    REFERRAL_EXPIRY_SWEEP_JOB,
    {},
    { repeat: { pattern: "0 3 * * *" }, jobId: REFERRAL_EXPIRY_SWEEP_JOB }
  );
}

export function startBillingWorker() {
  const worker = new Worker(BILLING_QUEUE_NAME, processJob, { connection, concurrency: 1 });

  worker.on("completed", (job) => console.log(`Billing job "${job.name}" completed.`));
  worker.on("failed", (job, err) => console.error(`Billing job "${job?.name}" failed:`, err.message));

  console.log("Billing worker started, listening for jobs...");
  return worker;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  startBillingWorker();
  scheduleMonthlyRollover();
  scheduleReferralExpirySweep();
}
