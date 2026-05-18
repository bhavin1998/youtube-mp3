import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { enqueue } from "@/lib/queue";
import { expandPlaylist } from "@/lib/downloader";


const PAGE_SIZE = 20;

const VALID_STATUSES = new Set(["pending", "processing", "done", "failed", "cancelled"]);

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || PAGE_SIZE)));
    const status = searchParams.get("status") || undefined;

    const where = status && VALID_STATUSES.has(status) ? { status } : {};

    const [jobs, total] = await Promise.all([
      prisma.downloadJob.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.downloadJob.count({ where }),
    ]);

    return NextResponse.json({ jobs, total, page, pageSize });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH() {
  try {
    const failed = await prisma.downloadJob.findMany({
      where: { status: "failed" },
      select: { id: true },
    });

    if (failed.length === 0) {
      return NextResponse.json({ retried: 0 });
    }

    const ids = failed.map((j) => j.id);

    await prisma.downloadJob.updateMany({
      where: { id: { in: ids } },
      data: { status: "pending", error: null, filePath: null },
    });

    after(() => ids.forEach((id) => enqueue(id)));

    return NextResponse.json({ retried: ids.length });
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
