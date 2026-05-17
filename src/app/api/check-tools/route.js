import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const YT_DLP = process.env.YT_DLP_PATH ?? "yt-dlp";

export async function GET() {
  const results = {};

  try {
    const { stdout } = await execFileAsync(YT_DLP, ["--version"]);
    results.ytDlp = { found: true, version: stdout.trim(), path: YT_DLP };
  } catch (err) {
    results.ytDlp = { found: false, error: err.message, path: YT_DLP };
  }

  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-version"]);
    results.ffmpeg = { found: true, version: stdout.split("\n")[0] };
  } catch (err) {
    results.ffmpeg = { found: false, error: err.message };
  }

  return NextResponse.json(results);
}
