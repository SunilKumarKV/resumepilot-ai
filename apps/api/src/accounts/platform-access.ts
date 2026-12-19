import { ConflictException } from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client.js";

// Serialize changes to the active admin set, including account deletion.
export async function lockPlatformAdmins(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(817321, 35)`;
}

export async function preventLastAdminRemoval(tx: Prisma.TransactionClient, id: string) {
  const activeAdmin = await tx.user.findFirst({
    where: { id, platformAdmin: true, suspendedAt: null }, select: { id: true },
  });
  if (activeAdmin && await tx.user.count({ where: { platformAdmin: true, suspendedAt: null } }) <= 1) {
    throw new ConflictException("The last active platform administrator must remain active.");
  }
}
