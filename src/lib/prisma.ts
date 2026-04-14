import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Get the PostgreSQL connection string.
 * Handles both standard postgres:// URLs and prisma+postgres:// URLs
 * (from `npx prisma dev` which embeds the real URL in the api_key).
 */
function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL || "";

  // Standard PostgreSQL URL — use as-is
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    return url;
  }

  // Prisma Postgres local dev — extract real DB URL from base64 api_key
  if (url.startsWith("prisma+postgres://")) {
    try {
      const parsed = new URL(url);
      const apiKey = parsed.searchParams.get("api_key");
      if (apiKey) {
        const decoded = JSON.parse(
          Buffer.from(apiKey, "base64").toString("utf-8")
        );
        if (decoded.databaseUrl) {
          return decoded.databaseUrl;
        }
      }
    } catch (e) {
      console.error("Failed to parse prisma+postgres URL:", e);
    }
  }

  // Fallback for local development
  return "postgresql://reglife:reglife_cs_2026@localhost:5432/reglife_cs";
}

function createPrismaClient() {
  const connectionString = getDatabaseUrl();
  console.log("[Prisma] Connecting to:", connectionString.replace(/:[^:@]+@/, ":***@"));
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
