import Link from "next/link";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { EvidenceChip } from "./ui/evidence-chip";
import { Badge } from "./ui/badge";
import { linkClass } from "./form-feedback";
const labels = {
  required: "Required skills",
  experience: "Experience",
  preferred: "Preferred skills",
};

export type GapGroup = {
  category: keyof typeof labels;
  items: Array<{ requirement: string; reason: string; nextStep: string }>;
};

const priorities = {
  required: { text: "High", Icon: ArrowUp, tone: "danger" },
  experience: { text: "Medium", Icon: Minus, tone: "warning" },
  preferred: { text: "Low", Icon: ArrowDown, tone: "neutral" },
} as const;

export function GapList({ groups, resumeId }: { groups: GapGroup[]; resumeId?: string }) {
  if (!groups.length) return <p className="text-sm text-ink-muted">The reviewed resume covers every scored requirement.</p>;

  return (
    <div className="space-y-3">
      {groups.map(({ category, items }) => {
        const { text, Icon, tone } = priorities[category];
        return (
          <section key={category} aria-label={labels[category]}>
            <h4 className="text-sm font-semibold text-ink-strong">{labels[category]}</h4>
            <ul className="mt-1 space-y-2">
              {items.map(({ requirement, reason, nextStep }) => (
                <li className="border-l-2 border-border-strong pl-3 text-sm wrap-anywhere" key={requirement}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{requirement}</p>
                    <Badge tone={tone}><Icon aria-hidden="true" className="mr-1 size-3" />{text} priority</Badge>
                  </div>
                  {category !== "experience" && <EvidenceChip subject={requirement}
                    note="The match result contains no supporting resume excerpt for this job requirement." />}
                  <details className="mt-2">
                    <summary className="cursor-pointer font-semibold">{nextStep ? "How to fix this" : "Why this is a gap"}</summary>
                    <p className="mt-2 text-ink-muted">{reason}</p>
                    {nextStep ? <p className="mt-1">{nextStep}</p> : <Link className={linkClass} href="/career">Explore learning priorities</Link>}
                    {resumeId && <Link className={`${linkClass} mt-2 inline-block`}
                      href={`/resumes?resumeId=${encodeURIComponent(resumeId)}#resume-section-${category === "experience" ? "workExperience" : "skills"}`}>
                      {category === "experience" ? "Review work experience" : "Review resume skills"}
                    </Link>}
                  </details>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
