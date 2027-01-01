import { buttonClass, inputClass } from "../../components/form-feedback";

export const filterKeys = ["q", "roles", "location", "workMode", "employmentType", "experience", "postedSince", "postedWithin", "company", "source"] as const;
export type Filters = Partial<Record<typeof filterKeys[number], string>>;

export function readFilters(query: Record<string, string | string[] | undefined>): Filters {
  return Object.fromEntries(filterKeys.flatMap((key) => typeof query[key] === "string" ? [[key, query[key]]] : []));
}

export function LiveFilters({ filters, roles = false, hybrid }: { filters: Filters; roles?: boolean; hybrid?: boolean }) {
  const inputs = [
    ["q", "Search title, company, or skills"],
    ...(roles ? [["roles", "Preferred roles"]] : []),
    ["location", "Location"], ["company", "Company"], ["workMode", "Work mode"], ["employmentType", "Employment type"],
  ] as const;
  return (
    <fieldset className="mt-3 grid min-w-0 gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
      <legend className="px-1 font-semibold">Search filters</legend>
      {inputs.map(([key, label]) => <label key={key} className="min-w-0 text-sm font-medium">
        {label}
        <input name={key} maxLength={800} className={inputClass} defaultValue={filters[key as keyof Filters]} />
      </label>)}
      <label className="text-sm font-medium">Experience requirement
        <select name="experience" className={inputClass} defaultValue={filters.experience ?? ""}>
          <option value="">Any experience</option><option value="entry">Entry level (zero years)</option>
          <option value="experienced">Experience required</option><option value="unspecified">Unspecified</option>
        </select>
      </label>
      <label className="text-sm font-medium">Posted on or after
        <input type="date" name="postedSince" className={inputClass} defaultValue={filters.postedSince} />
      </label>
      <label className="text-sm font-medium">Posted within
        <select name="postedWithin" className={inputClass} defaultValue={filters.postedWithin ?? ""}>
          <option value="">Any date</option><option value="24h">24 hours (UTC date)</option>
          <option value="7d">7 days</option><option value="30d">30 days</option>
        </select>
      </label>
      <label className="text-sm font-medium">Source
        <select name="source" className={inputClass} defaultValue={filters.source ?? ""}>
          <option value="">All sources</option><option value="provider">Synced providers</option><option value="campus">Campus</option>
          <option value="adzuna">Adzuna</option><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option>
          <option value="ashby">Ashby</option><option value="smartrecruiters">SmartRecruiters</option>
          <option value="recruitee">Recruitee</option><option value="career_page">Company career pages</option>
        </select>
      </label>
      <p className="text-sm text-ink-muted sm:col-span-2">Use semicolons to search for any of several values within a filter.</p>
      {hybrid !== undefined && <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="mt-1" name="mode" value="hybrid" defaultChecked={hybrid} />
        Include semantic results when available. Otherwise, search uses keywords. If Gemini is configured, it receives the search terms. Leave out personal information.
      </label>}
      <div><button className={buttonClass} type="submit">{roles ? "Find matches" : "Search live jobs"}</button></div>
    </fieldset>
  );
}
