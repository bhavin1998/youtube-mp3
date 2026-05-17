import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import "mariadb";

const globalForPrisma = globalThis;

function createAdapter() {
  const databaseUrlStr = process.env.DATABASE_URL;
  if (!databaseUrlStr) {
    return null;
  }
  try {
    const databaseUrl = new URL(databaseUrlStr);
    return new PrismaMariaDb({
      host: databaseUrl.hostname,
      port: Number(databaseUrl.port || 3306),
      user: decodeURIComponent(databaseUrl.username),
      password: decodeURIComponent(databaseUrl.password),
      database: databaseUrl.pathname.replace(/^\//, ""),
    });
  } catch (e) {
    console.error("[prisma] Failed to parse DATABASE_URL:", e);
    return null;
  }
}

function getPrismaClient() {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const adapter = createAdapter();
  const clientOptions = {};
  if (adapter) {
    clientOptions.adapter = adapter;
  }
  clientOptions.log = process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"];

  const client = new PrismaClient(clientOptions);
  
  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client;
  }
  return client;
}

// Export the prisma client. It is initialized lazily when any of its properties are accessed
// using a Proxy! This is extremely elegant and 100% prevents crashes during build or import when env vars are missing.
export const prisma = new Proxy({}, {
  get(target, prop) {
    const client = getPrismaClient();
    const value = client[prop];
    if (typeof value === "function") {
      return value.bind(client);
    }
    return value;
  }
});
