import { normalizeEvidence } from "../analysis/schema.js";
import type { ProfileEntry } from "../analysis/schema.js";

const months = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const monthNames = months.map((month) => month.length === 3 ? month : `${month}|${month.slice(0, 3)}`).join("|");
const date = `(?:\\d{4}-(?:0[1-9]|1[0-2])|(?:${monthNames})\\s+\\d{4})`;
const dateRange = new RegExp(
  `(?<![\\p{L}\\p{N}-])(${date})\\s*(?:to|through|[-–—])\\s*(${date})(?![\\p{L}\\p{N}-])`, "giu",
);

type Interval = { start: number; end: number };

function monthNumber(date: string): number {
  const [first, second] = date.toLowerCase().split(/[-\s]+/);
  if (/^\d+$/.test(first)) return Number(first) * 12 + Number(second) - 1;
  return Number(second) * 12 + months.findIndex((month) => month.startsWith(first));
}

function ranges(entry: ProfileEntry): Interval[] {
  return [entry.name, entry.details ?? ""].flatMap((text) =>
    [...text.matchAll(dateRange)].map(([, from, to]) => ({
      start: monthNumber(from),
      end: monthNumber(to) + 1, // The stated end month is included.
    })).filter(({ start, end }) => start >= 1900 * 12 && start < end),
  );
}

function phraseBoundary(phrase: string): RegExp {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Treat language-name punctuation as part of a token, e.g. C and C++.
  return new RegExp(`(?<![\\p{L}\\p{N}_+#])${escaped}(?![\\p{L}\\p{N}_+#])`, "u");
}

function monthLabel(index: number): string {
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}

export function experienceCoverage(minimumYears: number | null, roles: ProfileEntry[], phrases: string[]) {
  if (minimumYears === null || minimumYears === 0) {
    return {
      minimumYears, coverage: null, evidencedMonths: 0,
      status: minimumYears === 0 ? "zero_minimum" as const : "unspecified" as const,
      reason: minimumYears === 0 ? "The job explicitly requires zero years." : "The job gives no minimum experience.",
      evidence: [],
    };
  }

  const patterns = phrases.map(phraseBoundary);
  const intervals: Interval[] = [];
  const evidence = roles.flatMap((entry) => {
    const text = normalizeEvidence(`${entry.name} ${entry.details ?? ""}`).toLowerCase();
    if (!patterns.some((pattern) => pattern.test(text))) return [];
    const dated = ranges(entry);
    const [period] = dated;
    if (!period || dated.some(({ start, end }) => start !== period.start || end !== period.end)) return [];
    intervals.push(period);
    return [{
      ...entry,
      from: monthLabel(period.start),
      to: monthLabel(period.end - 1),
    }];
  });

  intervals.sort((a, b) => a.start - b.start);
  let evidencedMonths = 0;
  let lastEnd = 0;
  for (const { start, end } of intervals) {
    evidencedMonths += Math.max(0, end - Math.max(lastEnd, start));
    lastEnd = Math.max(lastEnd, end);
  }

  const coverage = Math.min((evidencedMonths / 12) / minimumYears, 1);
  return {
    minimumYears, coverage, evidencedMonths,
    status: evidencedMonths === 0 ? "not_evidenced" as const : coverage < 1 ? "partial" as const : "met" as const,
    reason: evidencedMonths === 0 ? "Experience not evidenced" :
      coverage < 1 ? "Documented relevant experience is below the stated minimum." :
        "Documented relevant experience meets the stated minimum.",
    evidence,
  };
}
