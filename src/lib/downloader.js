import { spawn } from "child_process";
import fs from "fs/promises";
import path from "path";
import { prisma } from "./prisma";

const LOG_DIR = path.join(process.cwd(), "logs");

async function writeFailedLog(jobId, url, errorMsg) {
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
    const timestamp = new Date().toISOString();
    const entry = `\n# Failed at ${timestamp} — Job #${jobId}\nURL: ${url}\nError: ${errorMsg ?? "Unknown error"}\n`;
    await fs.appendFile(path.join(LOG_DIR, "failed_jobs.txt"), entry, "utf-8");
  } catch {
    // log write failure must not crash the job processor
  }
}

const OUTPUT_DIR = path.join(process.cwd(), "public", "downloads");
const YT_DLP = process.env.YT_DLP_PATH ?? "yt-dlp";

// jobId -> ChildProcess
const activeProcesses = new Map();

function run(args, jobId) {
  return new Promise((resolve, reject) => {
    const proc = spawn(YT_DLP, args);
    if (jobId != null) activeProcesses.set(jobId, proc);

    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => (stdout += d));
    proc.stderr.on("data", (d) => (stderr += d));

    proc.on("close", (code) => {
      if (jobId != null) activeProcesses.delete(jobId);
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
      }
    });

    proc.on("error", (err) => {
      if (jobId != null) activeProcesses.delete(jobId);
      reject(err);
    });
  });
}

export function killJob(jobId) {
  const proc = activeProcesses.get(jobId);
  if (!proc) return false;
  proc.kill("SIGTERM");
  activeProcesses.delete(jobId);
  return true;
}

export async function expandPlaylist(url) {
  const out = await run(["--flat-playlist", "--print", "url", url], null);
  return out.trim().split("\n").filter(Boolean);
}

export async function processJob(jobId) {
  const current = await prisma.downloadJob.findUnique({ where: { id: jobId } });
  if (!current || current.status === "cancelled") return;

  await prisma.downloadJob.update({
    where: { id: jobId },
    data: { status: "processing" },
  });

  try {
    const job = await prisma.downloadJob.findUnique({ where: { id: jobId } });

    // Fetch title
    const titleOut = await run(["--print", "title", "--no-playlist", "--js-runtimes", "node", job.url], jobId);
    const title = titleOut.trim();
    await prisma.downloadJob.update({ where: { id: jobId }, data: { title } });

    // Download MP3
    const outputTemplate = path.join(OUTPUT_DIR, `${jobId}_%(title)s.%(ext)s`);
    await run(
      [
        "--extract-audio",
        "--audio-format", "mp3",
        "--audio-quality", "0",
        "--no-playlist",
        "--no-part",
        "--js-runtimes", "node",
        "--output", outputTemplate,
        job.url,
      ],
      jobId
    );

    // Resolve final filename by scanning output dir (avoids re-invoking yt-dlp on locked file)
    const files = await fs.readdir(OUTPUT_DIR);
    const mp3File = files.find((f) => f.startsWith(`${jobId}_`) && f.endsWith(".mp3"));
    if (!mp3File) throw new Error("Downloaded MP3 file not found after conversion");
    const relativePath = "/downloads/" + mp3File;

    await prisma.downloadJob.update({
      where: { id: jobId },
      data: { status: "done", filePath: relativePath },
    });
  } catch (err) {
    const current = await prisma.downloadJob.findUnique({ where: { id: jobId } });
    // Don't overwrite if already cancelled
    if (current?.status !== "cancelled") {
      await prisma.downloadJob.update({
        where: { id: jobId },
        data: { status: "failed", error: err.message?.slice(0, 500) ?? "Unknown error" },
      });
      await writeFailedLog(jobId, current?.url ?? "unknown", err.message);
    }
  }
}
