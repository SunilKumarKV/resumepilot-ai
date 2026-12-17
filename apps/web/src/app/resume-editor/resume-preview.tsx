import type { Content } from "./editor";

const labels = { skills: "Skills", education: "Education", projects: "Projects", internships: "Internships", workExperience: "Work experience", certifications: "Certifications" };

export function ResumePreview({ content, label = "Live resume preview" }: { content: Content; label?: string }) {
  const { template, typography, accent } = content.settings;
  const colors = { ink: "text-slate-900", teal: "text-teal-900", navy: "text-blue-900" };
  const sizes = { compact: "text-xs", standard: "text-sm", large: "text-base" };
  const modern = template === "modern";
  return <section aria-label={label} className="min-w-0 rounded-xl border border-border p-3 xl:sticky xl:top-24">
    <h2 className="mb-2 font-semibold">{label === "Live resume preview" ? "Live preview" : label}</h2>
    <div className={`space-y-4 rounded border border-slate-200 bg-white p-4 text-slate-900 wrap-anywhere sm:p-6 ${sizes[typography]}`}>
      <h3 className={`font-semibold ${colors[accent]} ${modern ? "border-b border-current pb-2 text-center text-2xl" : "text-xl"}`}>
        {content.title || "Resume title"}
      </h3>
      {content.summary && <div><h4 className={`font-semibold ${colors[accent]}`}>Summary</h4><p className="whitespace-pre-wrap">{content.summary}</p></div>}
      {content.order.filter((section) => content.sections[section].length > 0).map((section) => <div key={section}>
        <h4 className={`mb-1 font-semibold ${colors[accent]}`}>{labels[section]}</h4>
        {content.sections[section].map(({ name, details, bullets }, index) => <div key={index} className="mb-2">
          <p className="font-medium">{name || "Untitled entry"}</p>
          {details && <p className="whitespace-pre-wrap">{details}</p>}
          {bullets.some(Boolean) && <ul className="list-disc pl-5">{bullets.map((line, at) => line ? <li key={at}>{line}</li> : null)}</ul>}
        </div>)}
      </div>)}
    </div>
  </section>;
}
