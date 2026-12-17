import { checkReadability } from "./readability.js";

type Status = "Detected" | "Review needed" | "Unable to assess";
type Check = { id: string; label: string; points: number; status: Status; finding: string; nextStep: string };

const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const clearDate = new RegExp(`\\b${month}\\.?\\s+(?:19|20)\\d{2}\\b|\\b(?:19|20)\\d{2}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\\d|3[01]))?(?![\\d-])|\\b(?:19|20)\\d{2}\\s*(?:[-–—]|to)\\s*(?:(?:19|20)\\d{2}|present)\\b`, "iu");
const unclearDate = /\b\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})\b|\b(?:19|20)\d{2}-(?:00|1[3-9]|[2-9]\d)\b|\b\d{2}\s*[–—-]\s*\d{2}\b/u;
const dateLike = /(?:\b(?:19|20)\d{2}\s*[-–—]|\b(?:19|20)\d{2}\s+to\b|\b(?:dates?|graduat\w*|duration)\s*:)/iu;

export function assessReadiness(text: string, readability = checkReadability(text), format: "pdf" | "docx" = "pdf") {
  const clean = text.normalize("NFKC");
  const usable = (clean.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) >= 12;
  const status = (enabled: boolean, detected: boolean): Status => !enabled ? "Unable to assess" : detected ? "Detected" : "Review needed";
  const hasClearDate = clearDate.test(clean) || /\b(?:graduation|graduated|class of)\s*:?\s*(?:19|20)\d{2}\b/iu.test(clean);
  const hasUnclearDate = unclearDate.test(clean) || (!hasClearDate && dateLike.test(clean));

  const checks: Check[] = [
    { id: "extraction", label: "Extracted text", points: 30,
      status: status(usable || readability.extractionReviewNeeded, usable && !readability.extractionReviewNeeded),
      finding: readability.extractionReviewNeeded ? "Repeated replacement characters were detected." :
        usable ? "Usable text was detected without repeated replacement characters." : "Too little text was extracted to check reliability.",
      nextStep: format === "docx" ? "Compare the preview with your document. Save a fresh DOCX with editable text." :
        "Compare the preview with your document. Export a text-based PDF with a standard font and check that the text is selectable." },
    ...(["education", "skills", "projects"] as const).map((id): Check => {
      const heading = readability.headings.find((entry) => entry.id === id)!;
      return { id, label: `${heading.label} heading`, points: 15, status: status(usable, heading.detected),
        finding: !usable ? "Too little extracted text to check headings." :
          heading.detected ? "Standalone heading detected." : "Heading not detected in extracted text.",
        nextStep: `If this section is present, use a standalone ${heading.label} heading above its entries, then export again.` };
    }),
    ...[{ id: "email", label: "Email address", short: "Email", points: 10, detected: readability.emailDetected },
      { id: "phone", label: "Phone number", short: "Phone number", points: 5, detected: readability.phoneDetected }]
      .map(({ id, label, short, points, detected }): Check => ({
        id, label, points, status: status(usable, detected),
        finding: !usable ? "Too little extracted text to check contact fields." :
          `${short} ${detected ? "detected" : "not detected"} in extracted text.`,
        nextStep: "Check the preview. If you include this contact detail, put it on a selectable text line in the original document.",
      })),
    { id: "dates", label: "Readable dates", points: 5, status: status(usable && (hasClearDate || hasUnclearDate), !hasUnclearDate),
      finding: !usable || (!hasClearDate && !hasUnclearDate) ? "No assessable date pattern was detected." :
        hasUnclearDate ? "A date-like pattern may be ambiguous or unreadable." : "A recognizable date or year range was detected.",
      nextStep: "For dates you already include, use formats such as Jun 2024, 2024-06, or 2023–2024." },
    { id: "reading-order", label: "PDF reading order", points: 5, status: "Unable to assess",
      finding: format === "docx" ? "PDF layout checks are unavailable for DOCX." :
        "The stored text does not contain the PDF layout metadata needed to assess reading order.",
      nextStep: "Check the preview manually, especially when the original has columns." },
  ];
  const assessable = checks.filter(({ status }) => status !== "Unable to assess");
  const assessablePoints = assessable.reduce((total, { points }) => total + points, 0);
  const earnedPoints = assessable.filter(({ status }) => status === "Detected").reduce((total, { points }) => total + points, 0);
  return {
    version: "1.0.0", checks, earnedPoints, assessablePoints, totalPoints: 100,
    score: assessablePoints >= 60 ? Math.round(earnedPoints / assessablePoints * 100) : null,
    experienceHeadingDetected: readability.headings.some(({ id, detected }) => id === "experience" && detected),
  };
}
