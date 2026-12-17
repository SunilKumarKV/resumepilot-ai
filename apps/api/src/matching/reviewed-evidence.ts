import { normalizeEvidence, prepareResume, profileBullets, type EffectiveProfile, type ProfileEntry } from "../analysis/schema.js";
import { experienceCoverage } from "./experience.js";
import { phraseBoundary, relevantPhrases, skillRequirements, skillSpellings } from "./skills.js";
import type { scoreMatch } from "./score.js";

const credentials = [
  ["doctorate", /\b(?:doctorate|doctoral degree|ph\.?d\.?)\b/iu],
  ["master", /\b(?:master['’]?s?(?: degree)?|m\.?s\.?c\.?|m\.?c\.?a\.?|m\.?tech\.?)\b/iu],
  ["bachelor", /\b(?:bachelor['’]?s?(?: degree)?|b\.?s\.?c\.?|b\.?c\.?a\.?|b\.?tech\.?)\b/iu],
  ["associate", /\bassociate['’]?s?(?: degree)?\b/iu],
  ["diploma", /\bdiploma\b/iu],
] as const;

function excerpt(entry: ProfileEntry) {
  const original = entry.origin === "ai" ? entry.sourceExcerpt : [entry.name, entry.details].filter(Boolean).join(" · ");
  const safe = prepareResume(original);
  return safe && !safe.includes("[redacted]") ? safe.slice(0, 300) : "";
}

type Outcome = { name: string; status: "evidenced" | "unevidenced" | "ambiguous"; reason: string; excerpts: string[] };
type Job = Parameters<typeof scoreMatch>[1];

function educationOutcome(profile: EffectiveProfile, job: Job, name: string): Outcome {
  const pattern = /(?:\s+(?:is\s+)?required)?[.!]?$/iu;
  const [degree, alternate, ...more] = name.split(/\s+or\s+/iu);
  const criterion = normalizeEvidence(degree).replace(pattern, "").toLowerCase();
  const recognized = credentials.find(([, expression]) => expression.test(criterion));
  const credential = recognized?.[0];
  const generic = /^(?:a[n]?\s+)?(?:bachelor['’]?s?|master['’]?s?|associate['’]?s?|doctoral|doctorate)(?: degree)?$|^(?:a\s+)?diploma$/iu.test(criterion);
  const subject = /\bin\s+(.+)$/u.exec(criterion)?.[1];
  const exact = phraseBoundary(criterion.replace(/^(?:a|an)\s+/u, ""));
  const specificity = subject ? phraseBoundary(subject) : exact;
  const hasExtraConditions = /\b(?:and|plus|at least|minimum|accredited|preferred|pursuing|enrolled)\b/iu.test(criterion);
  const degreeEvidence = credential && !hasExtraConditions && profile.education.find((entry) => {
    const text = normalizeEvidence(`${entry.name} ${entry.details ?? ""}`).toLowerCase();
    if (/\b(?:pursuing|expected|in progress|enrolled|incomplete)\b/iu.test(text)) return false;
    return credentials.some(([kind, expression]) => kind === credential && expression.test(text)) &&
      (generic || specificity.test(text)) && Boolean(excerpt(entry));
  });
  if (degreeEvidence && !more.length) {
    return { name, status: "evidenced", reason: "The reviewed Education section supports the stated credential.", excerpts: [excerpt(degreeEvidence)] };
  }

  const equivalent = alternate && /^\s*(?:at least\s+)?(\d{1,2}(?:\.\d+)?)\s*\+?\s+years?\s+(?:of\s+)?(?:(?:equivalent|relevant)\s+)?experience(?:\s+(?:is\s+)?required)?[.!]?\s*$/iu.exec(alternate);
  if (credential && !hasExtraConditions && !more.length && equivalent && Number(equivalent[1]) > 0 && Number(equivalent[1]) <= 50) {
    const skills = skillRequirements(job.requiredSkills, job.preferredSkills);
    const experience = experienceCoverage(Number(equivalent[1]), [...profile.workExperience, ...profile.internships],
      relevantPhrases(job.title, skills.required, skills.preferred));
    const excerpts = experience.evidence.map(excerpt).filter(Boolean).slice(0, 3);
    if (experience.status === "met" && excerpts.length) {
      return { name, status: "evidenced", reason: "Dated relevant work or internships meet the explicit experience alternative.", excerpts };
    }
    if (experience.status !== "met" && !hasExtraConditions) {
      return { name, status: "unevidenced", reason: "The reviewed profile does not establish the credential or the specified alternative.", excerpts };
    }
  }
  if (!credential || hasExtraConditions || alternate || more.length) {
    return { name, status: "ambiguous", reason: "Review the qualification wording or equivalency with the employer. No automatic equivalency is assumed.", excerpts: [] };
  }
  return { name, status: "unevidenced", reason: "The reviewed Education section does not establish the stated credential and subject.", excerpts: [] };
}

export function reviewedEvidence(profile: EffectiveProfile, job: Job, requirements: unknown) {
  if (!requirements || typeof requirements !== "object") return undefined;
  const notes = requirements as { education?: unknown; keywords?: unknown };
  const education = typeof notes.education === "string" ? notes.education.split(/\n/u).map((value) => value.trim()).filter(Boolean).slice(0, 20) : [];
  const terms = typeof notes.keywords === "string" ? notes.keywords.split(/[\n,;]/u).map((value) => value.trim()).filter(Boolean).slice(0, 80) : [];
  const keywordNames = skillRequirements(terms, []).required.slice(0, 40);
  if (!education.length && !keywordNames.length) return undefined;

  const evidence = Object.values(profile).flatMap((entries) => entries.flatMap((entry) =>
    [excerpt(entry), ...profileBullets(entry).map(prepareResume)]
      .filter((snippet) => snippet && !snippet.includes("[redacted]"))
      .map((snippet) => ({ snippet, text: normalizeEvidence(snippet).toLowerCase() }))));
  return {
    education: [...new Set(education)].map((name) => educationOutcome(profile, job, name)),
    keywords: keywordNames.map((name): Outcome => {
      const patterns = skillSpellings(name).map(phraseBoundary);
      const excerpts = [...new Set(evidence.filter(({ text }) => patterns.some((pattern) => pattern.test(text)))
        .map(({ snippet }) => snippet))].slice(0, 3);
      return excerpts.length ? { name, status: "evidenced", reason: "Found in the reviewed resume evidence.", excerpts } :
        { name, status: "unevidenced", reason: "No matching term or supported alias in the reviewed resume evidence.", excerpts: [] };
    }),
  };
}
