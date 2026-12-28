export const syntheticJobSource = "Synthetic feed";

export function showPracticeJobs(env = process.env) {
  if (env.SHOW_SAMPLE_CONTENT !== "true" && (env.NODE_ENV === "production" || env.SHOW_SAMPLE_CONTENT !== undefined)) return false;
  return env.NODE_ENV !== "production" || env.SHOW_PRACTICE_JOBS === "true";
}

export function liveSourceKind(job: { provider: string | null; cell: unknown }) {
  return job.cell ? "campus" : job.provider === syntheticJobSource ? "practice" : "provider";
}

export function withLiveSourceKind<T extends Parameters<typeof liveSourceKind>[0]>(job: T) {
  return { ...job, sourceKind: liveSourceKind(job) };
}
