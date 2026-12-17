import { normalizeEvidence } from "../analysis/schema.js";
import type { ProfileEntry } from "../analysis/schema.js";

const aliases = new Map([
  ["js", "javascript"],
  ["ts", "typescript"],
  ["nodejs", "node.js"],
  ["node js", "node.js"],
  ["postgres", "postgresql"],
]);

export function canonicalSkill(value: string): string {
  const name = normalizeEvidence(value).toLowerCase();
  return aliases.get(name) ?? name;
}

export function skillSpellings(value: string): string[] {
  const key = canonicalSkill(value);
  return [key, ...[...aliases].filter(([, canonical]) => canonical === key).map(([alias]) => alias)];
}

export function phraseBoundary(phrase: string): RegExp {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Treat language-name punctuation as part of a token, e.g. C and C++.
  return new RegExp(`(?<![\\p{L}\\p{N}_+#])${escaped}(?![\\p{L}\\p{N}_+#])`, "u");
}

export function skillRequirements(required: string[], preferred: string[]) {
  const seen = new Set<string>();
  function unique(names: string[]) {
    return names.filter((name) => {
      const key = canonicalSkill(name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return { required: unique(required), preferred: unique(preferred) };
}

export function skillCoverage(requirements: string[], skills: ProfileEntry[]) {
  const evidence = new Map<string, ProfileEntry[]>();
  for (const entry of skills) {
    const key = canonicalSkill(entry.name);
    const entries = evidence.get(key) ?? [];
    entries.push(entry);
    evidence.set(key, entries);
  }

  const matches = requirements.map((name) => {
    const sources = evidence.get(canonicalSkill(name)) ?? [];
    return sources.length
      ? { name, status: "matched" as const, evidence: sources }
      : {
          name,
          status: "unevidenced" as const,
          reason: "No matching skill in the reviewed resume profile.",
          evidence: [],
        };
  });
  const matched = matches.filter((requirement) => requirement.status === "matched").length;
  return { matched, total: matches.length, requirements: matches };
}

export function relevantPhrases(jobTitle: string, required: string[], preferred: string[]): string[] {
  const canonical = new Set([...required, ...preferred].map(canonicalSkill));
  const equivalentSkills = [...aliases].filter(([, skill]) => canonical.has(skill)).map(([alias]) => alias);
  return [jobTitle, ...canonical, ...equivalentSkills].map((value) => normalizeEvidence(value).toLowerCase())
    .filter(Boolean);
}
