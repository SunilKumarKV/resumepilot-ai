import { fakeJobDraft, verifyJobDraft } from "../job-analysis.js";
import type { JobSourceAdapter, SourceListing } from "../source-adapter.js";
import { validateJobUrl } from "../url-policy.js";
import { SourceUnavailable } from "../sync-source.js";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === "object" ? value as Row : {};
const str = (value: unknown) => typeof value === "string" ? value.trim() : "";
const list = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new Error("Unexpected provider response");
  return value;
};
const plain = (value: unknown) => str(value).replace(/&(?:amp;)?(lt|gt|quot|amp|nbsp);/gi, (_, name: string) =>
  ({ lt: "<", gt: ">", quot: '"', amp: "&", nbsp: " " })[name.toLowerCase()] ?? "")
  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ").replace(/<\/?(?:p|div|li|br|h[1-6])\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, " ")
  .replace(/[^\S\n]+/g, " ").replace(/\n{2,}/g, "\n").trim();

export type CompanyBoard = {
  id: string; provider: string; slug: string; displayName: string; enabled: boolean;
  permissionBasis: string | null; permissionNote: string;
};

export function externalListing(id: unknown, fields: {
  title: unknown; company: string; location?: unknown; workMode?: unknown; employmentType?: unknown;
  description: unknown; applicationUrl: unknown; postingDate?: unknown;
}): SourceListing {
  if (typeof id !== "string" && typeof id !== "number") throw new Error("Missing posting ID");
  const url = new URL(str(fields.applicationUrl));
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid posting URL");
  const date = new Date(str(fields.postingDate));
  const description = plain(fields.description).slice(0, 20_000);
  const skills = verifyJobDraft(fakeJobDraft(description), description);
  return { externalId: String(id), status: "open", listing: {
    title: plain(fields.title).slice(0, 120), company: fields.company.slice(0, 120),
    location: plain(fields.location).slice(0, 120) || undefined,
    workMode: str(fields.workMode).slice(0, 80) || undefined,
    employmentType: str(fields.employmentType).slice(0, 80) || undefined,
    description: description.slice(0, 600),
    applicationUrl: url.href, postingDate: Number.isFinite(date.valueOf()) ? date.toISOString().slice(0, 10) : undefined,
    requiredSkills: skills.requiredSkills, preferredSkills: skills.preferredSkills,
  } };
}

function boundedDuration(value: string | undefined, fallback: number, max: number) {
  const milliseconds = Number(value);
  return Number.isSafeInteger(milliseconds) && milliseconds > 0 ? Math.min(milliseconds, max) : fallback;
}

export function providerSyncLimits(env = process.env) {
  return {
    pageTimeoutMs: boundedDuration(env.JOB_PROVIDER_TIMEOUT_MS, 15_000, 60_000),
    syncDeadlineMs: boundedDuration(env.JOB_SYNC_DEADLINE_MS, 600_000, 1_800_000),
  };
}

export async function providerJson(
  url: string, signal: AbortSignal, transport: typeof fetch, headers?: HeadersInit,
  timeout = providerSyncLimits().pageTimeoutMs,
): Promise<unknown> {
  signal.throwIfAborted();
  validateJobUrl(url);
  const response = await transport(url, {
    headers: { Accept: "application/json", ...headers }, redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  }).catch(() => { signal.throwIfAborted(); throw new SourceUnavailable(200); });
  if (response.status === 429 || response.status >= 500) {
    const hint = response.headers.get("retry-after");
    const wait = hint ? (/^\d+$/.test(hint) ? Number(hint) * 1000 : Date.parse(hint) - Date.now()) : 10_000;
    throw new SourceUnavailable(Math.max(0, wait));
  }
  if (!response.ok) throw new Error("Board lookup failed");
  return response.json();
}

export function companyBoardAdapter(board: CompanyBoard, transport = fetch, env = process.env): JobSourceAdapter | null {
  if (env.ENABLE_COMPANY_BOARD_SYNC !== "true" || !board.enabled || !board.permissionBasis ||
      !board.permissionNote.trim() || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(board.slug)) return null;
  const slug = encodeURIComponent(board.slug);
  const endpoints: Record<string, string> = {
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
    lever: `https://api.lever.co/v0/postings/${slug}?mode=json&limit=100`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${slug}`,
    smartrecruiters: `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100`,
    recruitee: `https://${slug}.recruitee.com/api/offers/`,
  };
  const endpoint = endpoints[board.provider];
  if (!endpoint || (board.provider === "recruitee" && !/^[a-z0-9-]{1,63}$/i.test(board.slug))) return null;

  const recruiteeToken = env[`RECRUITEE_CAREERS_TOKEN_${board.id.replaceAll("-", "_").toUpperCase()}`];
  const limits = providerSyncLimits(env);
  let snapshot: unknown;
  return {
    source: `company:${board.id}`,
    ...limits,
    async check(signal, cursor) {
      const url = new URL(endpoint);
      const offset = Number(cursor ?? 0);
      if (board.provider === "lever") url.searchParams.set("skip", String(offset));
      if (board.provider === "smartrecruiters") url.searchParams.set("offset", String(offset));
      const paged = ["lever", "smartrecruiters"].includes(board.provider);
      const headers = board.provider === "recruitee" && recruiteeToken ? { "X-Careers-Sites-Token": recruiteeToken } : undefined;
      if (paged || offset === 0) snapshot = await providerJson(url.href, signal, transport, headers, limits.pageTimeoutMs);
      const data = snapshot;
      const items = list(board.provider === "lever" ? data :
        row(data)[board.provider === "smartrecruiters" ? "content" : board.provider === "recruitee" ? "offers" : "jobs"]);
      const start = ["lever", "smartrecruiters"].includes(board.provider) ? 0 : offset;
      const listings: SourceListing[] = [];
      const errors: { code: string }[] = [];
      if (board.provider === "greenhouse") {
        const total = row(row(data).meta).total;
        if (total !== items.length ||
            new Set(items.map((item) => String(row(item).id))).size !== items.length) {
          errors.push({ code: "incomplete_greenhouse_snapshot" });
        }
      }
      const jobs = items.slice(start, start + 100).map(row);
      if (board.provider === "smartrecruiters") {
        for (let index = 0; index < jobs.length; index += 4) {
          signal.throwIfAborted();
          const batch = jobs.slice(index, index + 4);
          const enriched = await Promise.all(batch.map(async (job) => {
            const postingId = str(job.id);
            if (!/^[a-z0-9-]+$/i.test(postingId)) return job;
            try {
              const details = row(await providerJson(
                `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${postingId}`, signal, transport, undefined, limits.pageTimeoutMs,
              ));
              return { ...job, ...details };
            } catch {
              signal.throwIfAborted();
              return job;
            }
          }));
          jobs.splice(index, batch.length, ...enriched);
        }
      }
      for (const job of jobs) {
        if ((board.provider === "ashby" && job.isListed !== true) ||
            (board.provider === "greenhouse" && job.internal_job_id === null)) continue;
        const categories = row(job.categories);
        const location = row(job.location);
        const reader = row(row(job.jobAd).sections);
        const description = board.provider === "smartrecruiters" ? "" : job.descriptionPlain ?? job.description ?? job.content;
        try {
          if (!plain(job.title ?? job.text ?? job.name)) throw new Error("Missing posting title");
          listings.push(externalListing(job.id ?? job.jobUrl, {
            title: job.title ?? job.text ?? job.name, company: board.displayName,
            location: location.name ?? location.city ?? job.location ?? categories.location,
            workMode: job.workplaceType ?? (job.isRemote === true || location.remote === true ? "Remote" : undefined),
            employmentType: job.employmentType ?? categories.commitment ?? job.employment_type ?? row(job.typeOfEmployment).label,
            description: board.provider === "smartrecruiters" ? plain(row(reader.jobDescription).text) || "Read the full posting on the company site." : description,
            applicationUrl: job.applyUrl ?? job.careers_apply_url ?? job.absolute_url ?? job.hostedUrl ?? job.careers_url,
            postingDate: job.publishedAt ?? job.releasedDate ?? job.published_at ?? job.first_published,
          }));
        } catch { errors.push({ code: "invalid_listing" }); }
      }
      const next = offset + 100;
      const more = board.provider === "lever" ? items.length === 100 :
        board.provider === "smartrecruiters" ? Number(row(data).totalFound) > next : items.length > next;
      return { listings, errors, complete: errors.length === 0, nextCursor: more ? String(next) : undefined };
    },
  };
}
