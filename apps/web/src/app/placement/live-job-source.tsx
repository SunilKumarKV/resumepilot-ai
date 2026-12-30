import { linkClass } from "../../components/form-feedback";

const adzuna = {
  label: "Adzuna",
  site: "https://www.adzuna.co.uk/",
  countryHosts: new Map(Object.entries({
    gb: "www.adzuna.co.uk", us: "www.adzuna.com", at: "www.adzuna.at", au: "www.adzuna.com.au",
    be: "www.adzuna.be", br: "www.adzuna.com.br", ca: "www.adzuna.ca", ch: "www.adzuna.ch",
    de: "www.adzuna.de", es: "www.adzuna.es", fr: "www.adzuna.fr", in: "www.adzuna.in",
    it: "www.adzuna.it", mx: "www.adzuna.com.mx", nl: "www.adzuna.nl", nz: "www.adzuna.co.nz",
    pl: "www.adzuna.pl", sg: "www.adzuna.sg", za: "www.adzuna.co.za",
  })),
};

const launch = "noopener noreferrer nofollow";
const providerNames: Record<string, string> = {
  greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee", career_page: "company career page",
};

export type JobOrigin = { provider?: string | null; providerKind?: string | null };
export type JobAlternate = JobOrigin & { applicationUrl: string | null };

export function providerLabel({ provider, providerKind }: JobOrigin) {
  if (provider?.startsWith("Adzuna:")) return adzuna.label;
  return (providerKind && providerNames[providerKind]) || "company job board";
}

export function AdzunaAttribution({ provider }: JobOrigin) {
  if (!provider?.startsWith("Adzuna:")) return null;
  // The source key carries the sync host's ADZUNA_COUNTRY for this listing.
  const host = adzuna.countryHosts.get(provider.slice("Adzuna:".length));
  return <a className={`${linkClass} inline-flex min-h-[44px] min-w-[116px] items-center`}
    href={host ? `https://${host}/` : adzuna.site} target="_blank" rel={launch}>{adzuna.label}</a>;
}

export function JobPostingLinks({ applicationUrl, alternates = [], ...origin }: JobOrigin & {
  applicationUrl: string | null; alternates?: JobAlternate[];
}) {
  return <>
    {applicationUrl && <a className={`${linkClass} inline-flex min-h-[44px] items-center`} href={applicationUrl}
      target="_blank" rel={launch}>{origin.provider?.startsWith("Adzuna:") ? "Apply via Adzuna" :
        origin.provider ? "Apply on company site" : "Apply on source"}</a>}
    {!!alternates.length && <ul aria-label="Also listed on" className="flex flex-wrap items-center gap-x-3">
      <li aria-hidden="true">Also listed on</li>
      {alternates.map((alternate, index) => alternate.applicationUrl && <li key={`${alternate.applicationUrl}-${index}`}>
        <a className={`${linkClass} inline-flex min-h-[44px] items-center`} href={alternate.applicationUrl}
          target="_blank" rel={launch}>{providerLabel(alternate)}</a>
        <AdzunaAttribution provider={alternate.provider} />
      </li>)}
    </ul>}
  </>;
}

export function jobFreshness(checkedAt: string, now = Date.now()) {
  const hours = Math.floor(Math.max(0, now - Date.parse(checkedAt)) / 3_600_000);
  if (hours < 1) return "Updated within the last hour";
  const count = hours < 48 ? hours : Math.floor(hours / 24);
  const unit = hours < 48 ? "hour" : "day";
  return `Updated ${count} ${unit}${count === 1 ? "" : "s"} ago`;
}
