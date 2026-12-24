import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { createHash } from "node:crypto";
import type { JobSourceAdapter, SourceListing } from "../source-adapter.js";
import { fetchJobPage, validateJobUrl } from "../url-policy.js";
import { externalListing, providerSyncLimits, type CompanyBoard } from "./public-boards.js";

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === "object" ? value as Row : {};

function postings(value: unknown, depth = 0): Row[] {
  if (depth > 12 || !value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap((item) => postings(item, depth + 1));
  const item = record(value);
  const types = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
  const own = types.some((type) => ["JobPosting", "https://schema.org/JobPosting", "http://schema.org/JobPosting"].includes(String(type))) ? [item] : [];
  return [...own, ...postings(item["@graph"], depth + 1)];
}

function blocks(html: string) {
  const jobs: Row[] = [];
  let invalid = false;
  const pending: DefaultTreeAdapterTypes.ChildNode[] = [...parseFragment(html).childNodes].reverse();
  while (pending.length) {
    const node = pending.pop();
    if (!node || !("tagName" in node)) continue;
    if (node.tagName !== "script") {
      for (let index = node.childNodes.length - 1; index >= 0; index--) pending.push(node.childNodes[index]);
      continue;
    }
    if (!node.attrs.some(({ name, value }) => name === "type" && value.trim().toLowerCase() === "application/ld+json")) continue;
    const json = node.childNodes.map((child) => "value" in child ? child.value : "").join("");
    try { jobs.push(...postings(JSON.parse(json))); }
    catch { invalid = true; }
  }
  return { jobs, invalid };
}

function robotRules(text: string) {
  const groups: { names: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let group = { names: [] as string[], rules: [] as { allow: boolean; path: string }[] };
  for (const raw of text.split(/\r?\n/)) {
    const [, key, value] = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(raw.split("#")[0]) ?? [];
    if (!key) continue;
    switch (key.toLowerCase()) {
      case "user-agent":
        if (group.rules.length) {
          groups.push(group);
          group = { names: [], rules: [] };
        }
        group.names.push(value.toLowerCase());
        break;
      case "allow":
      case "disallow":
        if (group.names.length) group.rules.push({ allow: key.toLowerCase() === "allow", path: value });
        break;
    }
  }
  groups.push(group);
  const specific = groups.filter(({ names }) => names.includes("resumepilotbot"));
  return (specific.length ? specific : groups.filter(({ names }) => names.includes("*"))).flatMap(({ rules }) => rules);
}

function permitted(target: URL, rules: ReturnType<typeof robotRules>) {
  const normalize = (value: string) => value.replace(/%([a-f\d]{2})/gi, (escaped, hex: string) => {
    const character = String.fromCharCode(parseInt(hex, 16));
    return /[\w.~\-]/.test(character) ? character : escaped.toUpperCase();
  });
  const path = normalize(target.pathname + target.search);
  const matches = rules.filter((rule) => {
    if (!rule.path) return false;
    const pattern = normalize(rule.path);
    const terminal = pattern.endsWith("$");
    const parts = (terminal ? pattern.slice(0, -1) : pattern).split("*");
    const first = parts.shift() ?? "";
    if (!path.startsWith(first)) return false;
    if (!parts.length) return !terminal || path === first;
    const tail = terminal ? parts.pop() ?? "" : "";
    if (terminal && !path.endsWith(tail)) return false;
    const end = path.length - tail.length;
    let offset = first.length;
    for (const part of parts) {
      const position = path.indexOf(part, offset);
      if (position < 0) return false;
      offset = position + part.length;
    }
    return offset <= end;
  }).sort((left, right) => right.path.length - left.path.length || Number(right.allow) - Number(left.allow));
  return matches[0]?.allow ?? true;
}

export function careerPageAdapter(board: CompanyBoard, env = process.env, transport = fetchJobPage, clock = () => new Date()): JobSourceAdapter | null {
  if (env.ENABLE_CAREER_PAGE_SYNC !== "true" || !board.enabled || !board.permissionBasis || !board.permissionNote.trim() ||
      board.provider !== "career_page" || !env.PUBLIC_SITE_URL) return null;
  const page = validateJobUrl(board.slug);
  const contact = validateJobUrl(env.PUBLIC_SITE_URL);
  const headers = { "User-Agent": `ResumePilotBot/1.0 (+${contact.href})`, Accept: "text/html, text/plain" };
  const sameHost = (url: URL) => url.origin === page.origin;
  let rules: ReturnType<typeof robotRules> | undefined;
  return {
    source: `company:${board.id}`,
    closeMissing: true,
    registrySlug: board.slug,
    ...providerSyncLimits(env),
    async check(caller) {
      const signal = AbortSignal.any([caller, AbortSignal.timeout(15_000)]);
      if (!rules) {
        const robots = await transport(new URL("/robots.txt", page), signal, headers, sameHost);
        if (robots.status >= 200 && robots.status < 300) rules = robotRules(robots.body);
        else if ([404, 410].includes(robots.status)) rules = [];
        else return { listings: [], complete: false, errors: [{ code: "robots_unavailable" }] };
      }
      const allowed = (url: URL) => sameHost(url) && permitted(url, rules ?? []);
      if (!allowed(page)) return { listings: [], complete: false, errors: [{ code: "robots_denied" }] };
      const response = await transport(page, signal, headers, allowed);
      if ([404, 410].includes(response.status)) return { listings: [], complete: true, errors: [] };
      if (response.status !== 200) return { listings: [], complete: false, errors: [{ code: "page_unavailable" }] };
      const { jobs, invalid } = blocks(response.body);
      const errors: { code: string }[] = invalid ? [{ code: "invalid_json_ld" }] : [];
      const listings: SourceListing[] = [];
      if (jobs.length > 100) errors.push({ code: "page_limit" });
      for (const job of jobs.slice(0, 100)) {
        try {
          const addressValue = Array.isArray(job.jobLocation) ? job.jobLocation[0] : job.jobLocation;
          const address = record(record(addressValue).address);
          const link = validateJobUrl(new URL(typeof job.url === "string" ? job.url : response.url.href, response.url));
          const id = createHash("sha256").update(`${link.href}\n${String(record(job.identifier).value ?? job.title)}`).digest("hex");
          const expiry = typeof job.validThrough === "string" ? job.validThrough : "";
          const expires = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(expiry) ? `${expiry}T23:59:59.999Z` : expiry);
          if (expires < clock().getTime()) {
            listings.push({ externalId: id, status: "closed" });
            continue;
          }
          if (typeof job.title !== "string" || !job.title.trim()) throw new Error("Missing title");
          const listing = externalListing(id, {
            title: job.title, company: String(record(job.hiringOrganization).name ?? board.displayName),
            location: [address.addressLocality, address.addressRegion, address.addressCountry].filter((value) => typeof value === "string").join(", "),
            workMode: job.jobLocationType === "TELECOMMUTE" ? "Remote" : undefined,
            employmentType: Array.isArray(job.employmentType) ? job.employmentType.join(", ") : job.employmentType,
            description: job.description || "Read the full posting on the company site.",
            applicationUrl: link.href, postingDate: job.datePosted,
          });
          if (listing.status === "open" && Number.isFinite(expires)) {
            listing.listing.closingDate = new Date(expires).toISOString().slice(0, 10);
          }
          listings.push(listing);
        } catch { errors.push({ code: "invalid_listing" }); }
      }
      return { listings, complete: errors.length === 0, errors };
    },
  };
}
