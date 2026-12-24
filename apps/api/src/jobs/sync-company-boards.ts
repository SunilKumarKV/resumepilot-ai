import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { careerPageAdapter } from "./providers/career-page.js";
import { adzunaAdapter } from "./providers/adzuna.js";
import { companyBoardAdapter } from "./providers/public-boards.js";
import { syncJobSource } from "./sync-source.js";

const adzuna = adzunaAdapter();
if (process.env.ENABLE_COMPANY_BOARD_SYNC === "true" || process.env.ENABLE_CAREER_PAGE_SYNC === "true" || adzuna) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    if (adzuna) {
      const result = await syncJobSource(db, adzuna);
      console.log(JSON.stringify({ source: adzuna.source, ...result }));
      if (result.outcome !== "complete") process.exitCode = 1;
    }
    for (const company of await db.jobSourceCompany.findMany({ where: { enabled: true }, orderBy: { id: "asc" } })) {
      const adapter = company.provider === "career_page" ? careerPageAdapter(company) : companyBoardAdapter(company);
      if (!adapter) continue;
      const result = await syncJobSource(db, adapter);
      console.log(JSON.stringify({ source: adapter.source, ...result }));
      if (result.outcome === "failed" || result.outcome === "partial") process.exitCode = 1;
    }
  } finally {
    await db.$disconnect();
  }
}
