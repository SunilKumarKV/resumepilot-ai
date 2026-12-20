const sectionHeading = /^(?:professional summary|summary|profile|education|experience|work experience|skills|technical skills|projects|internships|certifications)\s*:?$/iu;
const titleWords = /\b(?:resume|curriculum|vitae|developer|engineer|designer|manager|analyst|student|consultant|specialist|associate|professional|coordinator|support|intern)\b/iu;
const tokens = /^(?:[\p{Lu}][\p{L}\p{M}'’.-]*)(?:\s+[\p{Lu}][\p{L}\p{M}'’.-]*){1,4}$/u;
const street = /\b(?:street|road|lane|avenue|drive|boulevard|court|sector|block|nagar|marg)\b/iu;
const initialsOnly = /^(?:[\p{Lu}][.\s]*){2,5}$/u;

function plausibleName(value: string) {
  return value.length <= 100 && tokens.test(value) && !initialsOnly.test(value) && !titleWords.test(value) && !street.test(value);
}

function plausibleAddress(value: string) {
  return value.length <= 180 && /\p{L}/u.test(value) && /\d/u.test(value) && street.test(value) && !/@|https?:/iu.test(value);
}

export function detectPreviewIdentity(text: string) {
  const header: string[] = [];
  for (const raw of text.split("\n").slice(0, 24)) {
    const line = raw.trim();
    if (sectionHeading.test(line) || header.length === 8) break;
    if (line) header.push(line);
  }

  const named = header.map((line) => /^name\s*:\s*(.+)$/iu.exec(line)?.[1]).find((value) => value && plausibleName(value));
  const name = named ?? header.slice(0, 2).find(plausibleName) ?? null;
  const address = header.flatMap((line, index) => {
    const labeled = /^address\s*:\s*(.*)$/iu.exec(line);
    const first = labeled ? labeled[1] || header[index + 1] : line;
    if (!first || !plausibleAddress(first)) return [];
    const next = header[index + (labeled && !labeled[1] ? 2 : 1)];
    const locality = next && /^(?=.*\p{L})(?=.*\b\d{5,6}\b)[\p{L}\p{M}\d ,.-]{1,75}$/u.test(next);
    return [locality ? `${first}, ${next}` : first];
  })[0] ?? null;

  return { name, address };
}
