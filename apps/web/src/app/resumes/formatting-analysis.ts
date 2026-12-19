const heading = /^(?:summary|profile|education|skills|technical skills|projects?|experience|work experience|internships?|certifications?)\s*:?$/iu;
const tableDividers = /\t| \| /u;
const columnGap = /\S {4,}\S/u;

export function analyzeFormatting(text: string) {
  const lines = text.split("\n");
  const numbered = lines.map((line, index) => ({ line, number: index + 1 }));
  const possibleTables = numbered.filter(({ line }) => line.split(tableDividers).filter((cell) => cell.trim()).length >= 2).map(({ number }) => number);
  const possibleColumns = numbered.filter(({ line }) => columnGap.test(line)).map(({ number }) => number);
  const longLines = numbered.filter(({ line }) => Array.from(line.trim()).length > 120).map(({ number }) => number);
  const orderWarnings = new Set<number>();
  const seen = new Set<string>();
  const content = numbered.map(({ line, number }) => ({ line: line.trim(), number })).filter(({ line }) => line);
  for (const [index, { line, number }] of content.entries()) {
    if (!heading.test(line)) continue;
    const key = line.replace(/\s*:\s*$/u, "").toLowerCase();
    const next = content[index + 1]?.line;
    if (seen.has(key) || (next && heading.test(next))) orderWarnings.add(number);
    seen.add(key);
  }
  return [
    { label: "Possible tables", lines: possibleTables, hint: "Tabs or vertical dividers may separate cells. Check that each row still reads as a complete statement." },
    { label: "Possible columns", lines: possibleColumns, hint: "Wide gaps between words can indicate side-by-side text. Compare the preview with the page layout." },
    { label: "Reading order cues", lines: [...orderWarnings], hint: "Repeated or consecutive section headings can indicate interrupted reading order. Review the surrounding extracted text." },
    { label: "Long extracted lines", lines: longLines, hint: "Lines over 120 characters may merge content that was separate on the page." },
  ];
}
