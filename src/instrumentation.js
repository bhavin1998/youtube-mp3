// Runs once when Next.js server starts (Node.js runtime only)
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { default: cron } = await import("node-cron");
  const { enqueuePendingJobs } = await import("./lib/queue");

  // Cron interval: default every 5 minutes. Override with CRON_SCHEDULE env var.
  // Format: standard cron "* * * * *"
  const schedule = process.env.CRON_SCHEDULE ?? "*/5 * * * *";

  cron.schedule(schedule, async () => {
    const added = await enqueuePendingJobs();
    if (added > 0) {
      console.log(`[cron] Enqueued ${added} pending job(s)`);
    }
  });

  console.log(`[cron] Bulk queue scanner started — schedule: "${schedule}"`);

  // Also pick up any pending jobs left over from before server restart
  const added = await enqueuePendingJobs();
  if (added > 0) {
    console.log(`[cron] Recovered ${added} pending job(s) from DB on startup`);
  }
}
