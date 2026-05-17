import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const [database] = await prisma.$queryRaw`
      SELECT DATABASE() AS database_name, VERSION() AS version
    `;

    return NextResponse.json({
      connected: true,
      database: database.database_name,
      version: database.version,
    });
  } catch (error) {
    return NextResponse.json(
      {
        connected: false,
        error: error.message,
      },
      { status: 500 }
    );
  }
}
