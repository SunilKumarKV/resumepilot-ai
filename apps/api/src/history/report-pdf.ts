import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import { redactDetectedPhones } from "../resumes/readability.js";
import type { buildComparison } from "../matching/comparison.js";

type Snapshot = Awaited<ReturnType<typeof buildComparison>>["snapshot"];
type Report = { snapshot: unknown; createdAt: Date };

const resolve = createRequire(import.meta.url).resolve;
const fontPaths = {
  latin: "@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
  latinExt: "@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff",
  vietnamese: "@fontsource/noto-sans/files/noto-sans-vietnamese-400-normal.woff",
  greekExt: "@fontsource/noto-sans/files/noto-sans-greek-ext-400-normal.woff",
  cyrillicExt: "@fontsource/noto-sans/files/noto-sans-cyrillic-ext-400-normal.woff",
  greek: "@fontsource/noto-sans/files/noto-sans-greek-400-normal.woff",
  cyrillic: "@fontsource/noto-sans/files/noto-sans-cyrillic-400-normal.woff",
  devanagari: "@fontsource/noto-sans/files/noto-sans-devanagari-400-normal.woff",
};

function fontFor(character: string): keyof typeof fontPaths {
  if (/[\p{Script=Devanagari}₹]/u.test(character)) return "devanagari";
  if (/[\u1f00-\u1fff]/u.test(character)) return "greekExt";
  if (/\p{Script=Greek}/u.test(character)) return "greek";
  if (/[\u0460-\u052f\u1c80-\u1c8a\u2de0-\u2dff\ua640-\ua69f]/u.test(character)) return "cyrillicExt";
  if (/\p{Script=Cyrillic}/u.test(character)) return "cyrillic";
  if (/[\u1ea0-\u1ef9₫]/u.test(character)) return "vietnamese";
  if (/[\u0100-\u02ff\u1e00-\u1eff]/u.test(character) && !/[ıŒœ]/u.test(character)) return "latinExt";
  return "latin";
}

function printable(value: string) {
  return redactDetectedPhones(value.normalize("NFC").replace(/\p{Zs}/gu, " "))
    .replace(/^[\t ]*(?:e-?mail|phone|mobile|telephone|contact|address|linkedin|website|portfolio)\s*:.*$/gim, "[contact removed]")
    .replace(/[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[contact removed]")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

export function writeUnicode(doc: PDFKit.PDFDocument, content: string, options?: {
  align?: "left" | "center"; links?: { text: string; link?: string }[];
}) {
  const runs: Array<{ font: keyof typeof fontPaths; text: string; link?: string }> = [];
  for (const run of options?.links ?? [{ text: content }]) {
    for (const char of run.text) {
      const last = runs.at(-1);
      const font = last && /[\p{M}\p{Join_Control}\s]/u.test(char) ? last.font : fontFor(char);
      if (last?.font === font && last.link === run.link) last.text += char;
      else runs.push({ font, text: char, link: run.link });
    }
  }
  runs.forEach((run, index) => doc.font(run.font).text(run.text, {
    continued: index < runs.length - 1, lineGap: 2,
    ...(options && { align: options.align, link: run.link ?? null, underline: Boolean(run.link) }),
  }));
}

function writeReport(doc: PDFKit.PDFDocument, report: Report) {
  const { result, requirements } = report.snapshot as Snapshot;
  const text = (content: string) => writeUnicode(doc, content);
  const line = (value: string) => {
    doc.fontSize(10).fillColor("#172a36");
    text(value);
  };
  const keepSpace = (points: number) => {
    if (doc.y > doc.page.height - doc.page.margins.bottom - points) doc.addPage();
  };
  const section = (title: string) => {
    keepSpace(62);
    doc.moveDown(0.8).font("latin").fontSize(14).fillColor("#125e57").text(title);
    doc.moveDown(0.25);
  };
  const content = (label: string, value: string) => line(`${label}: ${printable(value)}`);
  const number = (value: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
  const evidence = (entry: { origin: string; name: string; details: string | null; sourceExcerpt?: string }) => {
    content(entry.origin === "ai" ? "Resume evidence" : "Candidate-entered evidence", entry.name);
    if (entry.sourceExcerpt) content("Saved excerpt", entry.sourceExcerpt);
    else if (entry.details) content("Saved detail", entry.details);
  };

  doc.font("latin").fontSize(23).fillColor("#125e57").text("Resume-to-job match");
  doc.moveDown(0.35);
  content("Job", requirements.title);
  content("Resume", result.resume.fileName);
  line(`Saved: ${report.createdAt.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC")}`);
  line(`Scoring version: ${result.scoringVersion}`);
  line(result.score === null ? result.message ?? "Insufficient job requirements" : `Match score: ${result.score}%`);

  section("Saved job requirements");
  content("Required skills", requirements.requiredSkills.join(", ") || "Unspecified");
  content("Preferred skills", requirements.preferredSkills.join(", ") || "Unspecified");
  line(`Minimum experience: ${requirements.minimumExperienceYears === null ? "Unspecified" : `${requirements.minimumExperienceYears} years`}`);
  if (requirements.experienceNote) content("Experience notes", requirements.experienceNote);

  section("Score breakdown");
  if (result.score !== null) {
    line(`Calculation: ${number(result.rawPoints)} / ${number(result.applicableBaseWeight)} × 100 = ${result.score}% (rounded)`);
  }
  for (const [label, component] of [
    ["Required skills", result.components.required], ["Preferred skills", result.components.preferred],
  ] as const) {
    section(label);
    line(`Matched: ${component.matched} of ${component.total}`);
    line(`Raw points: ${number(component.rawPoints)} of ${component.baseWeight}; applicable weight: ${number(component.applicableWeight)}%`);
    for (const requirement of component.requirements) {
      keepSpace(45);
      content(requirement.status === "matched" ? "Matched" : "Unevidenced", requirement.name);
      if (requirement.status === "unevidenced") line(requirement.reason);
      requirement.evidence.forEach(evidence);
    }
  }
  section("Experience");
  line(`Raw points: ${number(result.components.experience.rawPoints)} of ${result.components.experience.baseWeight}; applicable weight: ${number(result.components.experience.applicableWeight)}%`);
  line(result.components.experience.reason);
  for (const entry of result.components.experience.evidence) {
    line(`Dates: ${entry.from} to ${entry.to}`);
    evidence(entry);
  }

  section("Prioritized gaps");
  if (!result.gaps.length) line("No gaps recorded.");
  const labels = { required: "Required skills", experience: "Experience", preferred: "Preferred skills" };
  for (const group of result.gaps) {
    section(labels[group.category]);
    for (const gap of group.items) {
      content("Requirement", gap.requirement);
      content("Reason", gap.reason);
      content("Next step", gap.nextStep);
      doc.moveDown(0.4);
    }
  }
}

export function renderPdf(title: string, draw: (doc: PDFKit.PDFDocument) => void, footer: boolean): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4", margins: { top: 58, bottom: 58, left: 54, right: 54 },
    bufferPages: true, info: { Title: title, Author: "ResumePilot AI" },
  });
  return new Promise((resolveBuffer, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("error", reject);
    doc.once("end", () => resolveBuffer(Buffer.concat(chunks)));
    try {
      for (const [font, path] of Object.entries(fontPaths)) doc.registerFont(font, resolve(path));
      draw(doc);
      const { count } = doc.bufferedPageRange();
      for (let index = 0; footer && index < count; index++) {
        doc.switchToPage(index);
        doc.font("latin").fontSize(9).fillColor("#48616e")
          .text(`ResumePilot AI  |  ${index + 1} / ${count}`, 54, doc.page.height - 38, { lineBreak: false });
      }
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}

export function renderReportPdf(report: Report) {
  return renderPdf("ResumePilot AI saved analysis", (doc) => writeReport(doc, report), true);
}

export function renderTextPdf(title: string, text: string, headings: readonly string[] = []) {
  return renderPdf(title, (doc) => {
    text.split("\n").forEach((line, index) => {
      if (!line) {
        doc.moveDown(0.6);
        return;
      }
      doc.fontSize(index === 0 ? 18 : headings.includes(line) ? 13 : 11).fillColor("#172a36");
      writeUnicode(doc, line.replace(/[\x00-\x1f\x7f]/g, " "));
    });
  }, false);
}
