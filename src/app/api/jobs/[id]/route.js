import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { killJob } from "@/lib/downloader";

export async function DELETE(request, { params }) {
  const id = Number(params.id);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
  }

  try {
    const job = await prisma.downloadJob.findUnique({ where: { id } });
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (job.status === "done" || job.status === "cancelled") {
      return NextResponse.json({ error: `Job already ${job.status}` }, { status: 409 });
    }

    killJob(id); // kill process if running

    const updated = await prisma.downloadJob.update({
      where: { id },
      data: { status: "cancelled", error: "Cancelled by user" },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
