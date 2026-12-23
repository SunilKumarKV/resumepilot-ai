import type { JobSourceAdapter, SourceListing } from "../source-adapter.js";
import { externalListing, providerJson, providerSyncLimits } from "./public-boards.js";

export function adzunaAdapter(env = process.env, transport = fetch): JobSourceAdapter | null {
  const { ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key, ADZUNA_COUNTRY: country } = env;
  if (env.ENABLE_ADZUNA_SYNC !== "true" || !id || !key || !country ||
      !/^(gb|us|at|au|be|br|ca|ch|de|es|fr|in|it|mx|nl|nz|pl|sg|za)$/.test(country) ||
      (env.NODE_ENV === "production" && env.ADZUNA_LICENSE_CONFIRMED !== "true")) return null;
  const limits = providerSyncLimits(env);
  return {
    source: `Adzuna:${country}`,
    ...limits,
    async check(signal, cursor) {
      const page = Number(cursor ?? 1);
      const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/${page}`);
      url.search = new URLSearchParams({ app_id: id, app_key: key, results_per_page: "50" }).toString();
      if (env.ADZUNA_KEYWORDS) url.searchParams.set("what", env.ADZUNA_KEYWORDS);
      if (env.ADZUNA_LOCATION) url.searchParams.set("where", env.ADZUNA_LOCATION);
      const data = await providerJson(url.href, signal, transport, undefined, limits.pageTimeoutMs) as {
        count?: number;
        results?: { id: unknown; title: unknown; description: unknown; created: unknown; redirect_url: unknown;
          company?: { display_name?: string }; location?: { display_name?: string }; contract_time?: string; contract_type?: string }[];
      };
      if (!Array.isArray(data.results) || typeof data.count !== "number") throw new Error("Invalid Adzuna page");
      const listings: SourceListing[] = [];
      const errors: { code: string }[] = [];
      for (const job of data.results) {
        try {
          listings.push(externalListing(job.id, {
            title: job.title, description: job.description, company: job.company?.display_name ?? "",
            location: job.location?.display_name, employmentType: job.contract_type ?? job.contract_time,
            postingDate: job.created, applicationUrl: job.redirect_url,
          }));
        } catch { errors.push({ code: "invalid_listing" }); }
      }
      return { listings, errors, complete: errors.length === 0,
        nextCursor: data.results.length === 50 && page * 50 < data.count ? String(page + 1) : undefined };
    },
  };
}
