import { unsupportedEvidence } from "./accounted-provider.js";
import { z } from "zod";
import { checkReadability } from "../resumes/readability.js";
import { normalizeEvidence, prepareResume, profileBullets, type EffectiveProfile } from "./schema.js";

export const qualitySections = ["projects", "internships", "workExperience"] as const;
const action = /^(?:i\s+)?(?:analysed|analyzed|built|created|debugged|designed|developed|documented|evaluated|fixed|implemented|maintained|organized|organised|presented|researched|tested|trained|updated|wrote)\b/iu;

function words(line: string) {
  return line.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
}

export function resumeQuality(text: string, profile: EffectiveProfile) {
  const resume = checkReadability(text);
  const entries = qualitySections.flatMap((section) => profile[section]);
  const assessedText = words(text) >= 20 || (entries.length > 0 && (profile.education.length > 0 || profile.skills.length > 0));
  const sectionSignals = [
    Boolean(profile.education.length || resume.headings.find(({ id }) => id === "education")?.detected),
    Boolean(profile.skills.length || resume.headings.find(({ id }) => id === "skills")?.detected),
    Boolean(entries.length || resume.headings.some(({ id, detected }) => detected && (id === "projects" || id === "experience"))),
  ];
  const statements = entries.flatMap((entry) => {
    const bullets = profileBullets(entry);
    if (bullets.length) return bullets;
    return [entry.details ?? (action.test(entry.name) ? entry.name : "")];
  }).map(normalizeEvidence);
  const hasStatements = statements.some(Boolean);
  const clear = statements.filter((text) => action.test(text) && words(text) >= 4);
  const concrete = clear.filter((text) => /\b(?:using|with|for|by|to|across|through|from)\s+\S+|\b\d+(?:\.\d+)?\s?(?:%|users?|tests?|pages?|records?|seconds?|minutes?)\b/iu.test(text));
  const checks = [
    { id: "sections", label: "Section completeness", weight: 30, assessable: assessedText,
      passed: sectionSignals.filter(Boolean).length, total: sectionSignals.length,
      strength: "Education, skills and activity evidence are present.",
      improvement: "Make Education, Skills and at least one project, internship or experience easy to find." },
    { id: "bullets", label: "Clear contribution bullets", weight: 40, assessable: hasStatements,
      passed: clear.length, total: statements.length,
      strength: "Reviewed contributions start with an action and identify the work.",
      improvement: "Start each reviewed contribution with an action you actually took, then name what you worked on." },
    { id: "evidence", label: "Concrete contribution evidence", weight: 30, assessable: hasStatements,
      passed: concrete.length, total: statements.length,
      strength: "Reviewed bullets include an approach, purpose, context or outcome.",
      improvement: "Add a tool, purpose or concrete outcome you can verify. Add a number only if you can substantiate it." },
  ].map((check) => ({ ...check, points: check.assessable ? check.weight * check.passed / check.total : 0 }));
  const coverage = checks.reduce((value, check) => value + (check.assessable ? check.weight : 0), 0);
  const points = checks.reduce((value, check) => value + check.points, 0);
  return { version: "1.0.0", checks, coverage, points, score: coverage >= 60 ? Math.round(100 * points / coverage) : null };
}

type Recipe = { kind: string; suggestion: string; reason: string };
export type EditorialOption = Recipe & {
  id: string;
  original: string;
  target?: { section: typeof qualitySections[number]; id: string; bulletIndex?: number };
};

function safeExcerpt(text: string) {
  const clean = prepareResume(text);
  return clean && !clean.includes("[redacted]") && clean.length <= 350 ? clean : "";
}

function recipe(original: string): Recipe | null {
  const edits = [
    { kind: "Action verbs", pattern: /^i\s+(built|created|designed|developed|implemented|tested|wrote)\b/iu,
      replace: (_: string, verb: string) => verb[0].toUpperCase() + verb.slice(1).toLowerCase(),
      reason: "Lead with the action already stated in your resume." },
    { kind: "Weak wording", pattern: /\b(?:in order to|utili[sz]ed)\b/iu,
      replace: (phrase: string) => /^in/iu.test(phrase) ? "to" : "used",
      reason: "Use a shorter phrase while preserving the original claim." },
    { kind: "Grammar and mechanics", pattern: /\s+([.,;!?])|^([a-z])/u,
      replace: (_: string, punctuation?: string, first?: string) => punctuation ?? first?.toUpperCase() ?? "",
      reason: "Correct capitalization or punctuation spacing without changing the facts." },
  ];
  for (const edit of edits) {
    const suggestion = original.replace(edit.pattern, edit.replace);
    if (suggestion !== original) return { kind: edit.kind, suggestion, reason: edit.reason };
  }
  return null;
}

export function editorialOptions(text: string, profile: EffectiveProfile): EditorialOption[] {
  const options: EditorialOption[] = [];
  function add(original: string, option: Recipe, target?: EditorialOption["target"]) {
    if (options.length < 12 && !options.some((item) => item.original === original && item.kind === option.kind)) {
      options.push({ id: String(options.length + 1), original, ...option, target });
    }
  }

  const lines = text.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  const heading = lines.findIndex((line) => /^(?:professional\s+)?summary\s*:?$/iu.test(line));
  const summary = heading < 0 ? "" : safeExcerpt(lines[heading + 1] ?? "");
  if (words(summary) >= 4) {
    const rewrite = recipe(summary);
    add(summary, { kind: "Professional summary",
      suggestion: rewrite?.suggestion ?? "Lead with one role-relevant skill and a project or outcome already documented in your resume.",
      reason: rewrite?.reason ?? "Connect the summary to an example the reader can verify elsewhere in your resume." });
  }

  let requestedOutcome = false;
  for (const section of qualitySections) {
    for (const entry of profile[section]) {
      const sources = [entry.details ?? "", ...profileBullets(entry)];
      sources.forEach((source, index) => {
        const original = safeExcerpt(source);
        if (!original) return;
        const target = { section, id: entry.id, ...(index > 0 && { bulletIndex: index - 1 }) };
        const rewrite = recipe(original);
        if (rewrite) add(original, rewrite, target);
        if (!requestedOutcome && !/\b\d+(?:\.\d+)?\s?(?:%|users?|tests?|pages?|records?|seconds?|minutes?)\b/iu.test(original)) {
          add(original, { kind: "Achievement evidence",
            suggestion: "What outcome can you verify? Add that outcome, with a number only if you have a record of it.",
            reason: "A documented outcome gives context without guessing about impact." });
          requestedOutcome = true;
        }
      });
    }
  }
  return options;
}

const selection = z.strictObject({ ids: z.array(z.string()).max(5) });

export function selectEditorial(output: unknown, options: EditorialOption[]) {
  const { ids } = selection.parse(output);
  return [...new Set(ids)].map((id) => {
    const option = options.find((item) => item.id === id);
    if (!option) throw unsupportedEvidence("Unknown editorial option");
    return option;
  });
}

export const editorialResponse = {
  type: "OBJECT",
  properties: { ids: { type: "ARRAY", maxItems: "5", items: { type: "STRING" } } },
  required: ["ids"],
};
