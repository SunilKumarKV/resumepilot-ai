import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { companyBoardAdapter } from "./providers/public-boards.js";
import { syncJobSource } from "./sync-source.js";

if (process.env.ENABLE_COMPANY_BOARD_SYNC === "true") {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    for (const company of await db.jobSourceCompany.findMany({ where: { enabled: true }, orderBy: { id: "asc" } })) {
      const adapter = companyBoardAdapter(company);
      if (!adapter) continue;
      const result = await syncJobSource(db, adapter);
      console.log(JSON.stringify({ source: adapter.source, ...result }));
      if (result.outcome === "failed" || result.outcome === "partial") process.exitCode = 1;
    }
  } finally {
    await db.$disconnect();
  }
}
