import type { PrismaClient } from "../generated/prisma/client.js";
import { utcDay } from "../placement/access.js";

type Listing = {
  id: string;
  provider: string | null;
  title: string;
  company: string | null;
  location: string | null;
  applicationUrl: string | null;
  postingDate: Date | null;
  duplicateOfId: string | null;
};

function normalize(value: string | null) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
}

function applicationKey(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    for (const name of [...url.searchParams.keys()]) {
      if (name.startsWith("utm_") || ["gclid", "fbclid"].includes(name)) url.searchParams.delete(name);
    }
    url.searchParams.sort();
    const host = url.hostname.replace(/^www\./, "");
    return { host, key: host + url.pathname.replace(/\/+$/, "") + url.search };
  } catch { return null; }
}

const adzuna = (job: Listing) => job.provider?.startsWith("Adzuna:") === true;

function samePosting(left: Listing, right: Listing) {
  if (left.provider === right.provider) return false;
  const a = applicationKey(left.applicationUrl);
  const b = applicationKey(right.applicationUrl);
  if (!a || !b) return false;
  const days = left.postingDate && right.postingDate
    ? Math.abs(left.postingDate.getTime() - right.postingDate.getTime()) / 86_400_000 : null;
  if (a.key === b.key) return days === null || days <= 2;
  // Only Adzuna redirect URLs can differ from the original company application URL.
  const redirect = adzuna(left) ? a : adzuna(right) ? b : null;
  return redirect !== null && adzuna(left) !== adzuna(right) &&
    /(?:^|\.)adzuna\.[a-z.]+$/.test(redirect.host) && Boolean(normalize(left.location)) &&
    days !== null && days <= 2;
}

export function providerDuplicateLinks(listings: Listing[]) {
  const groups = new Map<string, Listing[]>();
  const links = new Map<string, string>();
  for (const job of [...listings].sort((a, b) => Number(adzuna(a)) - Number(adzuna(b)) || a.id.localeCompare(b.id))) {
    const company = normalize(job.company);
    const title = normalize(job.title);
    if (!company || !title) continue;
    const fingerprint = JSON.stringify([company, title, normalize(job.location)]);
    const primaries = groups.get(fingerprint) ?? [];
    const matches = primaries.filter((primary) => samePosting(primary, job));
    if (matches.length === 1) links.set(job.id, matches[0].id);
    else groups.set(fingerprint, [...primaries, job]);
  }
  return links;
}

export function reconcileProviderDuplicates(db: PrismaClient, now = new Date()) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(42719, 615)) AS source_lock`;
    const listings = await tx.campusJob.findMany({
      where: { cellId: null, status: "published", OR: [{ closingDate: null }, { closingDate: { gte: utcDay(now) } }],
        AND: [{ OR: [{ provider: { startsWith: "Adzuna:" } }, { provider: { startsWith: "company:" } }] }] },
      select: { id: true, provider: true, title: true, company: true, location: true, applicationUrl: true, postingDate: true, duplicateOfId: true },
    });
    const links = providerDuplicateLinks(listings);
    const ids = listings.map(({ id }) => id);
    await tx.campusJob.updateMany({
      where: { duplicateOfId: { not: null }, id: { notIn: ids } }, data: { duplicateOfId: null },
    });
    for (const job of listings) {
      const duplicateOfId = links.get(job.id) ?? null;
      if (job.duplicateOfId !== duplicateOfId) {
        await tx.campusJob.update({ where: { id: job.id }, data: { duplicateOfId } });
      }
    }
  }, { timeout: 30_000 });
}
