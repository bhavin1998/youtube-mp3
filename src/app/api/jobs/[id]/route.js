import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { killJob } from "@/lib/downloader";
import { enqueue } from "@/lib/queue";
import fs from "fs/promises";
import path from "path";

export async function PATCH(request, { params: paramsPromise }) {
  const { id: rawId } = await paramsPromise;
  const id = Number(rawId);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
  }

  try {
    const job = await prisma.downloadJob.findUnique({ where: { id } });
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (job.status !== "failed" && job.status !== "cancelled") {
      return NextResponse.json({ error: `Cannot retry job with status: ${job.status}` }, { status: 409 });
    }

    const updated = await prisma.downloadJob.update({
      where: { id },
      data: { status: "pending", error: null, filePath: null },
    });

    after(() => enqueue(id));

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request, { params: paramsPromise }) {
  const { id: rawId } = await paramsPromise;
  const id = Number(rawId);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
  }

  const hard = new URL(request.url).searchParams.get("hard") === "1";

  try {
    const job = await prisma.downloadJob.findUnique({ where: { id } });
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (!hard) {
      // Soft cancel — works for pending and processing (handles race condition)
      if (job.status !== "pending" && job.status !== "processing") {
        return NextResponse.json({ error: `Cannot cancel job with status: ${job.status}` }, { status: 409 });
      }
      killJob(id);
      const updated = await prisma.downloadJob.update({
        where: { id },
        data: { status: "cancelled", error: "Cancelled by user" },
      });
      return NextResponse.json(updated);
    }

    // Hard delete — remove record and file
    killJob(id);
    if (job.filePath) {
      const absPath = path.join(process.cwd(), "public", "downloads", path.basename(job.filePath));
      await fs.rm(absPath, { force: true });
    }
    await prisma.downloadJob.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
