export const syntheticJobSource = "Synthetic feed";

export function showPracticeJobs(env = process.env) {
  return env.NODE_ENV !== "production" &&
    (env.SHOW_SAMPLE_CONTENT === undefined || env.SHOW_SAMPLE_CONTENT === "true");
}

export function liveSourceKind(job: { provider: string | null; cell: unknown }) {
  return job.cell ? "campus" : job.provider === syntheticJobSource ? "practice" : "provider";
}

export function withLiveSourceKind<T extends Parameters<typeof liveSourceKind>[0]>(job: T) {
  return { ...job, sourceKind: liveSourceKind(job) };
}
