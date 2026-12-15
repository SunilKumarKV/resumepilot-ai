import { buttonClass, inputClass } from "../../components/form-feedback";

export const filterKeys = ["q", "roles", "location", "workMode", "employmentType", "experience", "postedSince"] as const;
export type Filters = Partial<Record<typeof filterKeys[number], string>>;

export function readFilters(query: Record<string, string | string[] | undefined>): Filters {
  return Object.fromEntries(filterKeys.flatMap((key) => typeof query[key] === "string" ? [[key, query[key]]] : []));
}

export function LiveFilters({ filters, roles = false }: { filters: Filters; roles?: boolean }) {
  const inputs = [
    ["q", "Search title, company, or skills"],
    ...(roles ? [["roles", "Preferred roles"]] : []),
    ["location", "Location"], ["workMode", "Work mode"], ["employmentType", "Employment type"],
  ] as const;
  return (
    <fieldset className="mt-3 grid gap-3 rounded-xl border border-stone-200 p-4 sm:grid-cols-2">
      <legend className="px-1 font-semibold">Search filters</legend>
      {inputs.map(([key, label]) => <label key={key} className="text-sm font-medium">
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
      <p className="text-sm text-slate-600 sm:col-span-2">Use semicolons to search for any of several values within a filter.</p>
      <div><button className={buttonClass} type="submit">{roles ? "Find matches" : "Search live jobs"}</button></div>
    </fieldset>
  );
}
