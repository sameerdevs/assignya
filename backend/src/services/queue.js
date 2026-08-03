import { Queue } from "bullmq";
import IORedis from "ioredis";
import { env } from "../config/env.js";

export const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });

export const GENERATION_QUEUE_NAME = "generation-jobs";

export const generationQueue = new Queue(GENERATION_QUEUE_NAME, { connection });

export const HUMANIZE_QUEUE_NAME = "humanize-jobs";

export const humanizeQueue = new Queue(HUMANIZE_QUEUE_NAME, { connection });

export const BILLING_QUEUE_NAME = "billing-jobs";

export const billingQueue = new Queue(BILLING_QUEUE_NAME, { connection });
