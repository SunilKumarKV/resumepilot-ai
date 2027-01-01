import type { Prisma } from "../generated/prisma/client.js";

const heartbeatPrefix = "worker:analysis:";
export const heartbeatIntervalMs = 15_000;
export const failureWindowMinutes = 10;

function workerKey(env = process.env) {
  const revision = env.RENDER_GIT_COMMIT;
  return heartbeatPrefix + (revision && /^[a-f0-9]{40}$/i.test(revision) ? revision.slice(0, 24).toLowerCase() : "local");
}

function seconds(value: string | undefined) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 86_400 ? parsed : 600;
}

export async function recordWorkerHeartbeat(db: Prisma.TransactionClient, now = new Date(), env = process.env) {
  const key = workerKey(env);
  await db.operationsFlag.upsert({
    where: { key },
    create: { key, enabled: true, updatedAt: now },
    update: { updatedAt: now },
  });
}

export async function analysisWorkerHealth(db: Prisma.TransactionClient, now = new Date(), env = process.env) {
  const heartbeatMaxAgeSeconds = seconds(env.WORKER_HEARTBEAT_MAX_AGE_SECONDS);
  const queueMaxAgeSeconds = seconds(env.ANALYSIS_QUEUE_MAX_AGE_SECONDS);
  const queued = { state: "queued" };
  const [heartbeat, queuedCount, oldest, oldestRunnable, abandoned, recentFailures] = await Promise.all([
    db.operationsFlag.findUnique({ where: { key: workerKey(env) }, select: { updatedAt: true } }),
    db.resumeAnalysisJob.count({ where: queued }),
    db.resumeAnalysisJob.findFirst({ where: queued, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    db.resumeAnalysisJob.findFirst({ where: { ...queued, availableAt: { lte: now } },
      orderBy: { availableAt: "asc" }, select: { availableAt: true } }),
    db.resumeAnalysisJob.count({ where: { state: "running", leaseUntil: { lte: now } } }),
    db.resumeAnalysisJob.count({ where: { state: "failed", finishedAt: { gte: new Date(+now - failureWindowMinutes * 60_000) } } }),
  ]);
  const age = (at: Date) => Math.max(0, Math.floor((+now - +at) / 1000));
  const lastHeartbeatAt = heartbeat?.updatedAt ?? null;
  const oldestQueuedAgeSeconds = oldest ? age(oldest.createdAt) : null;
  const oldestRunnableAgeSeconds = oldestRunnable ? age(oldestRunnable.availableAt) : null;
  const issues = [
    ...(!lastHeartbeatAt || age(lastHeartbeatAt) >= heartbeatMaxAgeSeconds ? ["heartbeat_missing_or_stale"] : []),
    ...((oldestRunnableAgeSeconds ?? 0) >= queueMaxAgeSeconds ? ["queue_delayed"] : []),
    ...(abandoned ? ["expired_claims"] : []),
  ];
  return { status: issues.length ? "unavailable" as const : "ready" as const, issues,
    lastHeartbeatAt, queuedCount, oldestQueuedAgeSeconds, oldestRunnableAgeSeconds,
    expiredClaims: abandoned, recentFailures, failureWindowMinutes, heartbeatMaxAgeSeconds, queueMaxAgeSeconds };
}
