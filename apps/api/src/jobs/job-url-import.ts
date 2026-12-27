import { Body, Controller, Header, HttpCode, Post, UnprocessableEntityException, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { RateLimit } from "../accounts/attempt-limit.js";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import { validate } from "../accounts/validation.js";
import { jobPostingBlocks, jobPostingListing, permitted, robotRules } from "./providers/career-page.js";
import { fetchJobPage, isDeniedHost, validateJobUrl } from "./url-policy.js";

const input = z.strictObject({ url: z.string().trim().max(2048).pipe(z.url({ protocol: /^https$/ })) });
const unreadable = () => new UnprocessableEntityException("We couldn't read this page. Paste the description instead.");

export async function importJobDraft(value: string, transport = fetchJobPage) {
  if (isDeniedHost(value)) {
    throw new UnprocessableEntityException({
      code: "job_import_denied",
      message: "This site doesn't allow automated import. Paste the job description instead.",
    });
  }
  try {
    const page = validateJobUrl(value);
    const signal = AbortSignal.timeout(15_000);
    const contact = process.env.PUBLIC_SITE_URL ? validateJobUrl(process.env.PUBLIC_SITE_URL).origin : undefined;
    const headers = { "User-Agent": contact ? `ResumePilotBot/1.0 (+${contact})` : "ResumePilotBot/1.0",
      Accept: "text/html, text/plain" };
    // Each request and redirect is DNS-validated and pinned by fetchJobPage.
    const sameOrigin = (url: URL) => url.origin === page.origin;
    const robots = await transport(new URL("/robots.txt", page), signal, headers, sameOrigin);
    if (!((robots.status >= 200 && robots.status < 300) || [404, 410].includes(robots.status))) throw unreadable();
    const rules = robotRules(robots.status < 300 ? robots.body : "");
    const allowed = (url: URL) => sameOrigin(url) && permitted(url, rules);
    if (!allowed(page)) throw unreadable();
    const response = await transport(page, signal, headers, allowed);
    if (response.status !== 200) throw unreadable();
    const { jobs } = jobPostingBlocks(response.body);
    if (jobs.length !== 1) throw unreadable();
    // Keep the submitted posting destination rather than a link embedded by the page.
    const result = jobPostingListing({ ...jobs[0], url: response.url.href }, response.url, "", new Date());
    if (result.status !== "open" || !result.listing.description) throw unreadable();
    const { title, company, location, description, requiredSkills, preferredSkills } = result.listing;
    return { title, company: company || null, location: location || null, description, requiredSkills, preferredSkills,
      importedFromUrl: true as const, minimumExperienceYears: null, experienceNote: null, originalUrl: response.url.href };
  } catch {
    throw unreadable();
  }
}

@Controller("jobs")
@UseGuards(SessionGuard)
export class JobUrlImportController {
  @Post("import-url")
  @UseGuards(OriginGuard)
  @RateLimit("importJobUrl")
  @Header("Cache-Control", "private, no-store")
  @HttpCode(200)
  import(@Body() body: unknown) {
    return importJobDraft(validate(input, body).url);
  }
}
