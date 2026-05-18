import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

const globalForPrisma = globalThis;

function createAdapter() {
  const databaseUrl = new URL(process.env.DATABASE_URL);

  // Use 127.0.0.1 instead of localhost to force TCP — avoids Unix socket
  // lookup failures on Linux shared hosting (Hostinger / Phusion Passenger).
  const host = databaseUrl.hostname === "localhost" ? "127.0.0.1" : databaseUrl.hostname;

  return new PrismaMariaDb({
    host,
    port: Number(databaseUrl.port || 3306),
    user: decodeURIComponent(databaseUrl.username),
    password: decodeURIComponent(databaseUrl.password),
    database: databaseUrl.pathname.replace(/^\//, ""),
    connectTimeout: 10000,
    acquireTimeout: 15000,
  });
}

export const prisma =
  globalForPrisma.prisma ??
  (() => {
    const client = new PrismaClient({
      adapter: createAdapter(),
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
    globalForPrisma.prisma = client;
    return client;
  })();
