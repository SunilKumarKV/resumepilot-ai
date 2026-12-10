import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "prisma/config";

const envFile = "../../.env";
if (existsSync(envFile)) {
  loadEnvFile(envFile);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx src/jobs/seed.ts" },
  datasource: { url: process.env.DATABASE_URL },
});
