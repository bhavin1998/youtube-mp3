import { spawn } from "child_process";
import path from "path";
import { prisma } from "./prisma";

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
    const titleOut = await run(["--print", "title", "--no-playlist", job.url], jobId);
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
        "--output", outputTemplate,
        job.url,
      ],
      jobId
    );

    // Resolve final filename
    const fileOut = await run(
      [
        "--print", "filename",
        "--extract-audio",
        "--audio-format", "mp3",
        "--no-playlist",
        "--output", outputTemplate,
        job.url,
      ],
      null // read-only, don't track
    );
    const relativePath = "/downloads/" + path.basename(fileOut.trim());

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
    }
  }
}
