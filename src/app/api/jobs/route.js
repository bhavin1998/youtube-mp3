import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { enqueue } from "@/lib/queue";
import { expandPlaylist } from "@/lib/downloader";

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

function isPlaylistUrl(url) {
  const parsed = new URL(url);
  return (
    parsed.pathname === "/playlist" ||
    (!parsed.searchParams.get("v") && !!parsed.searchParams.get("list"))
  );
}

export async function POST(request) {
  try {
    const { url } = await request.json();

    if (!url || (!url.includes("youtube.com") && !url.includes("youtu.be"))) {
      return NextResponse.json({ error: "Invalid YouTube URL" }, { status: 400 });
    }

    if (isPlaylistUrl(url)) {
      const videoUrls = await expandPlaylist(url);
      if (videoUrls.length === 0) {
        return NextResponse.json({ error: "No videos found in playlist" }, { status: 400 });
      }
      const jobs = await Promise.all(
        videoUrls.map((videoUrl) =>
          prisma.downloadJob.create({ data: { url: videoUrl, status: "pending" } })
        )
      );
      after(() => jobs.forEach((j) => enqueue(j.id)));
      return NextResponse.json({ playlist: true, count: jobs.length, jobs }, { status: 201 });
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
