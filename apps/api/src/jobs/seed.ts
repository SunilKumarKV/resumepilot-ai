import { showPracticeJobs } from "./job-source-kind.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { seedJobCatalog } from "./catalog.seed.js";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_FIXTURES_IN_PRODUCTION !== "true") {
  console.error("Refusing to seed a production-mode database without ALLOW_FIXTURES_IN_PRODUCTION=true.");
  process.exitCode = 1;
} else if (!showPracticeJobs()) console.log("Practice job seeding is disabled.");
else await seed();

async function seed() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DATABASE_URL before seeding the job catalog.");

  const database = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await seedJobCatalog(database);
    console.log("Practice job catalog seeded.");
  } finally {
    await database.$disconnect();
  }
}
