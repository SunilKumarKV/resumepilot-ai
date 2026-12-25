import { showPracticeJobs } from "./job-source-kind.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { seedJobCatalog } from "./catalog.seed.js";

if (!showPracticeJobs()) console.log("Practice job seeding is disabled.");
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
