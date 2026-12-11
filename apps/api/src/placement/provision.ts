import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { email } from "../accounts/validation.js";
import { PrismaClient } from "../generated/prisma/client.js";

const args = z.tuple([
  z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  z.string().trim().min(1).max(120).refine((name) => !name.includes("\0")),
  email,
]).safeParse(process.argv.slice(2));

if (!args.success || !process.env.DATABASE_URL) {
  process.exitCode = 1;
  console.error('Supply DATABASE_URL, then run placement:provision <cell-slug> "<cell-name>" <existing-account-email>.');
} else {
  const [slug, name, coordinatorEmail] = args.data;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    await db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email: coordinatorEmail }, select: { id: true } });
      if (!user) throw new Error("Register the coordinator account first.");
      const cell = await tx.placementCell.upsert({ where: { slug }, create: { slug, name }, update: {} });
      if (cell.name !== name) throw new Error("That slug already belongs to a cell with a different name.");
      const membership = await tx.placementMembership.upsert({
        where: { cellId_userId: { cellId: cell.id, userId: user.id } },
        create: { cellId: cell.id, userId: user.id, role: "coordinator" }, update: {},
      });
      if (membership.role !== "coordinator") throw new Error("The account already has a student membership in this cell.");
    });
    console.log("Placement coordinator provisioned.");
  } catch (error) {
    console.error(error instanceof Error && [
      "Register the coordinator account first.",
      "That slug already belongs to a cell with a different name.",
      "The account already has a student membership in this cell.",
    ].includes(error.message) ? error.message : "Could not provision the placement coordinator. Check the database and retry.");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
