import { processJob } from "./downloader";
import { prisma } from "./prisma";

// Delay between downloads (ms). Increase to reduce YouTube block risk.
const BETWEEN_DELAY_MS = parseInt(process.env.DOWNLOAD_BETWEEN_DELAY_MS ?? "8000");

const queue = []; // jobId[]
let running = false;
let currentJobId = null;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function drain() {
  if (running || queue.length === 0) return;
  running = true;

  while (queue.length > 0) {
    currentJobId = queue.shift();
    try {
      await processJob(currentJobId);
    } catch {
      // processJob handles its own DB error updates
    }
    currentJobId = null;

    if (queue.length > 0) {
      // Rest between downloads so YouTube doesn't rate-limit
      await sleep(BETWEEN_DELAY_MS);
    }
  }

  running = false;
}

export function enqueue(jobId) {
  if (currentJobId === jobId || queue.includes(jobId)) return; // already queued
  queue.push(jobId);
  drain(); // fire-and-forget
}

export function getQueueStatus() {
  return {
    running,
    currentJobId,
    queued: queue.length,
    queuedIds: [...queue],
    betweenDelayMs: BETWEEN_DELAY_MS,
  };
}

/** Called by cron — picks up any pending DB jobs not already queued */
export async function enqueuePendingJobs() {
  const pending = await prisma.downloadJob.findMany({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  let added = 0;
  for (const { id } of pending) {
    if (currentJobId !== id && !queue.includes(id)) {
      queue.push(id);
      added++;
    }
  }

  if (added > 0) drain();
  return added;
}
