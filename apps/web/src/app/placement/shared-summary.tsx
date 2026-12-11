const reportDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

type Component = { rawPoints: number; baseWeight: number; applicableWeight: number; matched?: number; total?: number };

export type SharedSummary = {
  jobTitle: string; reportDate: string; score: number | null; scoringVersion: string;
  components: Record<"required" | "preferred" | "experience", Component>;
  gaps: Array<{ category: "required" | "preferred" | "experience"; items: Array<{
    requirement: string; reason: string; nextStep: string;
  }> }>;
};
export type SharedListing = Pick<SharedSummary, "jobTitle" | "reportDate" | "score"> & { id: string };

const titles = { required: "Required skills", preferred: "Preferred skills", experience: "Experience" };
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export function SharedReportSummary({ summary }: { summary: SharedSummary }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{summary.jobTitle}</h2>
        <p>{summary.score === null ? "Insufficient job requirements" : `Resume-to-job match · ${summary.score}%`}</p>
        <p className="text-sm text-slate-700">
          Saved {reportDate.format(new Date(summary.reportDate))} UTC · Scoring version {summary.scoringVersion}
        </p>
      </div>
      <section aria-label="Score breakdown">
        <h3 className="font-semibold">Score breakdown</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {(["required", "preferred", "experience"] as const).map((key) => {
            const component = summary.components[key];
            return <li key={key}>{titles[key]} · {format.format(component.rawPoints)} / {component.baseWeight} points
              · {format.format(component.applicableWeight)}% applicable weight
              {component.total !== undefined && ` · ${component.matched} of ${component.total} matched`}</li>;
          })}
        </ul>
      </section>
      <section aria-label="Prioritized gaps">
        <h3 className="font-semibold">Prioritized gaps</h3>
        {!summary.gaps.length && <p>No gaps recorded.</p>}
        {summary.gaps.map(({ category, items }) => (
          <div key={category} className="mt-2 text-sm">
            <h4 className="font-medium">{titles[category]}</h4>
            <ul className="list-disc space-y-1 pl-5">
              {items.map(({ requirement, reason, nextStep }, index) =>
                <li key={index}><span className="font-medium">{requirement}</span> · {reason} {nextStep}</li>)}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
