const sections = [
  { id: "education", label: "Education", variants: ["education", "academic background", "academic qualifications"] },
  { id: "skills", label: "Skills", variants: ["skills", "technical skills", "core skills"] },
  { id: "projects", label: "Projects", variants: ["projects", "academic projects", "personal projects"] },
  {
    id: "experience",
    label: "Experience or Internships",
    variants: ["experience", "work experience", "professional experience", "internship", "internships", "internship experience"],
  },
] as const;

const email = /(?<![\p{L}\p{N}._%+'-])[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)*\.[\p{L}]{2,}/u;
const phonePatterns = [
  // Explicit international calling prefix, with up to 15 digits.
  /(?<![\p{L}\p{N}])(?:\+|00)[1-9](?:[ .()-]{0,4}\d){7,14}(?![ .()-]{0,4}\d)(?![\p{L}\p{N}])/u,
  // Indian mobile with optional national trunk prefix or domestic landline.
  /(?<![\p{L}\p{N}+])0?[6-9]\d{2}[ .-]?\d{2}[ .-]?\d[ .-]?\d{4}(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}+])0[1-8]\d{1,3}[ .-]\d{3,4}[ .-]\d{4}(?![\p{L}\p{N}])/u,
  // North American area code with parentheses or conventional separators.
  /(?<![\p{L}\p{N}+])(?:\([2-9]\d{2}\)[ .-]?|[2-9]\d{2}[ .-])[2-9]\d{2}[ .-]\d{4}(?![\p{L}\p{N}])/u,
];

const phoneRedactions = phonePatterns.map((pattern) => new RegExp(pattern.source, "gu"));

export function redactDetectedPhones(text: string): string {
  return phoneRedactions.reduce((value, pattern) => value.replace(pattern, "[redacted]"), text);
}

export function detectContactFields(text: string) {
  const normalized = text.normalize("NFKC").replace(/\p{Zs}/gu, " ");
  const lines = normalized.split(/\r\n?|\n|\f/u);
  return {
    email: lines.map((line) => email.exec(line)?.[0]).find(Boolean) ?? null,
    phone: lines.flatMap((line) => phonePatterns.map((pattern) => pattern.exec(line)?.[0])).find(Boolean) ?? null,
  };
}

export function checkReadability(text: string) {
  const lines = text.split(/\r\n?|\n|\f/u).map((line) => line.normalize("NFKC").replace(/\p{Zs}/gu, " "));
  const headings = new Set(lines.map((line) =>
    line.trim().replace(/\s*:\s*$/u, "").replace(/\s+/gu, " ").toLowerCase(),
  ));
  const firstReplacement = text.indexOf("\uFFFD");
  return {
    headings: sections.map(({ id, label, variants }) => ({
      id, label, detected: variants.some((variant) => headings.has(variant)),
    })),
    emailDetected: lines.some((line) => email.test(line)),
    phoneDetected: lines.some((line) => phonePatterns.some((pattern) => pattern.test(line))),
    extractionReviewNeeded: firstReplacement >= 0 && text.indexOf("\uFFFD", firstReplacement + 1) >= 0,
  };
}
