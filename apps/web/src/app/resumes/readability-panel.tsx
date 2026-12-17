import { linkClass } from "../../components/form-feedback";

export type Readiness = {
  version: string;
  earnedPoints: number;
  assessablePoints: number;
  totalPoints: number;
  score: number | null;
  experienceHeadingDetected: boolean;
  checks: { id: string; label: string; points: number; status: "Detected" | "Review needed" | "Unable to assess"; finding: string; nextStep: string }[];
};

export function ReadabilityPanel({ readiness, format }: { readiness: Readiness; format: "pdf" | "docx" }) {
  const { score, version, assessablePoints, totalPoints, earnedPoints, checks } = readiness;
  const ordered = [...checks].sort((a, b) => Number(b.status === "Review needed") - Number(a.status === "Review needed") || b.points - a.points);
  return (
    <section aria-labelledby="readability-title" className="mt-7 space-y-3 border-t border-border pt-5">
      <h3 id="readability-title" className="text-xl font-semibold">ATS Readiness</h3>
      <p className="text-sm text-ink-muted">ResumePilot’s {format.toUpperCase()} readability diagnostic · Rubric {version}</p>
      <p className="text-2xl font-semibold">{score === null ? "Insufficient data" : `${score}% readiness`}</p>
      <p className="text-sm">{earnedPoints} of {assessablePoints} assessable points earned · Coverage {assessablePoints} of {totalPoints} points</p>
      {score === null && <p className="text-sm">At least 60 assessable points are needed to show a score.</p>}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {ordered.map(({ id, label, status, points, finding, nextStep }) => (
          <li key={id} className="p-3 text-sm">
            <h4 className="font-semibold">{label} · {points} points</h4>
            <p className={status === "Review needed" ? "font-medium text-warning" : "font-medium text-ink"}>{status}</p>
            <p>{finding}</p>
            {status !== "Detected" && <p className="mt-1 text-ink-muted">{nextStep}</p>}
          </li>
        ))}
      </ul>
      <p className="text-sm">{readiness.experienceHeadingDetected ? "Experience or Internships heading detected." :
        "Experience headings are optional. Fresher resumes can use education and projects as evidence."}</p>
      <a href="#resume-file" className={linkClass}>Upload a revised resume</a>
    </section>
  );
}
