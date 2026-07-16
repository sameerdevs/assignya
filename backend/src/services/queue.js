import { Queue } from "bullmq";
import IORedis from "ioredis";
import { env } from "../config/env.js";

export const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });

export const GENERATION_QUEUE_NAME = "generation-jobs";

export const generationQueue = new Queue(GENERATION_QUEUE_NAME, { connection });
