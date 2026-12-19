const spelling = new Map(Object.entries({
  acheived: "achieved", acheivement: "achievement", adress: "address", calender: "calendar",
  communcation: "communication", comunication: "communication", developement: "development",
  enviroment: "environment", experienceing: "experiencing", implemention: "implementation",
  independant: "independent", managment: "management", maintanance: "maintenance",
  neccessary: "necessary", occassion: "occasion", oppurtunity: "opportunity",
  recieve: "receive", recieved: "received", responsibilites: "responsibilities",
  sucessful: "successful", seperate: "separate", succesfully: "successfully",
  techncial: "technical", writting: "writing", teammwork: "teamwork",
}));

export const actionVerbs = {
  Building: ["Built", "Implemented", "Designed"],
  Analysis: ["Analyzed", "Measured", "Investigated"],
  Collaboration: ["Coordinated", "Presented", "Facilitated"],
  Operations: ["Maintained", "Resolved", "Documented"],
} as const;

export type Finding = {
  kind: "Spelling" | "Grammar" | "Weak wording" | "Possible passive voice" | "Summary";
  excerpt: string; start: number; end: number; line: number; column: number; advice: string;
};

export function checkWriting(text: string, ignored: readonly string[]) {
  const ignoredWords = new Set(ignored.map((word) => word.trim().toLowerCase()));
  const lines = [...text.matchAll(/[^\n]*(?:\n|$)/gu)].filter(([line]) => line.length);
  const findings: Finding[] = [];
  const emit = (kind: Finding["kind"], advice: string, line: number, column: number, length: number) => {
    if (findings.length >= 100) return;
    const start = lines[line].index + column;
    findings.push({ kind, excerpt: text.slice(start, start + length), start, end: start + length,
      line: line + 1, column: column + 1, advice });
  };
  for (const [index, [line]] of lines.entries()) {
    for (const word of line.matchAll(/(?<![\p{L}\d@.])[a-z]+(?![\p{L}\d@])/giu)) {
      const key = word[0].toLowerCase();
      const correction = spelling.get(key);
      if (correction && !ignoredWords.has(key)) emit("Spelling", `Check whether you meant “${correction}”.`, index, word.index, word[0].length);
    }
    for (const match of line.matchAll(/\b(?:the\s+the|and\s+and|a\s+a|i\s+has|we\s+was|they\s+was|an\s+university|a\s+hour)\b/giu)) {
      emit("Grammar", "Check the repeated word, article, or subject–verb agreement.", index, match.index, match[0].length);
    }
    for (const match of line.matchAll(/[^.!?\n]+[.!?]?/gu)) {
      const phrase = match[0].trim();
      if (!phrase) continue;
      const start = match.index + match[0].indexOf(phrase);
      if (/\b(?:responsible for|helped with|worked on|involved in|various tasks)\b/iu.test(phrase)) {
        emit("Weak wording", "Name the action you took and the work you can verify.", index, start, phrase.length);
      }
      if (/\b(?:was|were|been|being)\s+(?:[a-z]+ed|built|written|made)\b/iu.test(phrase)) {
        emit("Possible passive voice", "If you took the action, consider starting with an action verb that describes it.", index, start, phrase.length);
      }
    }
  }

  const heading = lines.findIndex(([line]) => /^\s*(?:professional\s+summary|summary|profile)\s*:?\s*$/iu.test(line));
  const endHeading = /^\s*(?:education|skills|projects?|work experience|experience|internships?|certifications?|achievements|employment|technical skills)\s*:?\s*$/iu;
  const summary = [];
  for (let i = heading + 1; heading >= 0 && i < lines.length && i <= heading + 12; i++) {
    const raw = lines[i][0];
    if (endHeading.test(raw)) break;
    if (!raw.trim()) {
      if (summary.length) break;
      continue;
    }
    summary.push({ index: i, raw, line: raw.trim() });
  }
  const wording = summary.map(({ line }) => line).join(" ");
  const words = wording.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const specificity = /\b(?:project|developed|built|designed|implemented|analyzed|managed|coordinated|degree|internship|certified)\b/iu.test(wording);
  const relevance = /\b(?:developer|engineer|analyst|designer|specialist|assistant|intern|coordinator|consultant|manager|researcher|support|testing|education|finance|sales|marketing|healthcare|data|operations)\b/iu.test(wording);
  const first = summary[0];
  if (first) {
    const column = first.raw.indexOf(first.line);
    if (words < 20 || words > 80) emit("Summary", "Review the length. Roughly 20–80 words can give readers enough context to understand your focus.", first.index, column, first.line.length);
    if (!specificity) emit("Summary", "Add one specific example you can verify elsewhere in the resume.", first.index, column, first.line.length);
    if (!relevance) emit("Summary", "Name the role or field you are targeting. Relevance to a specific job needs your review.", first.index, column, first.line.length);
  }
  return {
    findings: findings.sort((a, b) => a.start - b.start),
    summary: first ? { words, specificity, relevance } : null,
  };
}
