import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { enqueue } from "@/lib/queue";

export async function GET() {
  try {
    const jobs = await prisma.downloadJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return NextResponse.json(jobs);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { url } = await request.json();

    if (!url || (!url.includes("youtube.com") && !url.includes("youtu.be"))) {
      return NextResponse.json({ error: "Invalid YouTube URL" }, { status: 400 });
    }

    const job = await prisma.downloadJob.create({
      data: { url, status: "pending" },
    });

    after(() => enqueue(job.id));

    return NextResponse.json(job, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
