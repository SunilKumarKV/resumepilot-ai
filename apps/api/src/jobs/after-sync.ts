import type { PrismaClient } from "../generated/prisma/client.js";
import { alertNewListings } from "../job-alerts/worker.js";
import { embeddingVersion } from "../semantic/embeddings.js";
import { enqueueJobEmbeddings } from "../semantic/job-index.js";

export type SyncChanges = { publishedIds: string[]; openedIds: string[] };

export async function completeJobSync(db: PrismaClient, { publishedIds, openedIds }: SyncChanges, env = process.env) {
  const model = embeddingVersion(env);
  const ids = [...new Set(publishedIds)];
  if (model) {
    for (let offset = 0; offset < ids.length; offset += 500) {
      const batch = ids.slice(offset, offset + 500);
      await enqueueJobEmbeddings(db, model, batch.length, batch);
    }
  }
  await alertNewListings(db, [...new Set(openedIds)]);
}
