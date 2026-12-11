import { linkClass } from "../../components/form-feedback";

export type Readability = {
  headings: Array<{ id: string; label: string; detected: boolean }>;
  emailDetected: boolean;
  phoneDetected: boolean;
  extractionReviewNeeded: boolean;
};

export function ReadabilityPanel({ checks }: { checks: Readability }) {
  const items = [
    ...checks.headings.map(({ id, label, detected }) => ({
      id, label: `${label} heading`,
      status: detected ? "Detected" : "Heading not detected",
      review: !detected,
      guidance: detected ? "Keep the heading on its own line." :
        `Use a standalone ${id === "experience" ? "Experience or Internships" : label} heading above those entries, then export the PDF again.`,
    })),
    ...[
      { id: "email", label: "Email address", detected: checks.emailDetected },
      { id: "phone", label: "Phone number", detected: checks.phoneDetected },
    ].map(({ id, label, detected }) => ({
      id, label, status: detected ? "Detected" : "Review needed", review: !detected,
      guidance: detected ? "Check the extracted preview for accuracy." :
        "If you include this contact detail, put it on a selectable text line in the original document and export again.",
    })),
    {
      id: "extraction", label: "Extracted text",
      status: checks.extractionReviewNeeded ? "Review needed" : "No repeated replacement characters detected",
      review: checks.extractionReviewNeeded,
      guidance: checks.extractionReviewNeeded
        ? "The parser found repeated replacement characters. Check the preview for garbled words and export a new PDF using a standard font."
        : "Compare the preview with your original document for missing or out-of-order text.",
    },
  ];

  return (
    <section aria-labelledby="readability-title" className="mt-7 space-y-3 border-t border-stone-200 pt-5">
      <h3 id="readability-title" className="text-xl font-semibold">Readability Checks</h3>
      <p className="text-sm text-slate-700">These checks show what ResumePilot’s parser detected in the extracted text.</p>
      <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200">
        {items.map(({ id, label, status, review, guidance }) => (
          <li key={id} className="p-3 text-sm">
            <h4 className="font-semibold">{label}</h4>
            <p className={review ? "font-medium text-amber-900" : "font-medium text-teal-800"}>{status}</p>
            <p className="mt-1 text-slate-700">{guidance}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm">In the original document, choose File → Export or Save As PDF and check that you can select the text.</p>
      <a href="#resume-file" className={linkClass}>Upload a revised PDF</a>
    </section>
  );
}
