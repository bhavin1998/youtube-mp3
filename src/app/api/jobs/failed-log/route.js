import fs from "fs/promises";
import path from "path";

const LOG_PATH = path.join(process.cwd(), "logs", "failed_jobs.txt");

export async function GET() {
  let content;
  try {
    content = await fs.readFile(LOG_PATH, "utf-8");
  } catch {
    content = "No failed jobs logged yet.\n";
  }

  const date = new Date().toISOString().slice(0, 10);
  return new Response(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="failed_jobs_${date}.txt"`,
    },
  });
}
