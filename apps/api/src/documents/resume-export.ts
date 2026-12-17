import { renderPdf, writeUnicode } from "../history/report-pdf.js";
import { sectionNames, type EditorContent } from "./document-input.js";

const accents = { ink: "172A36", teal: "125E57", navy: "243D7C" };
const sizes = { compact: 10, standard: 11, large: 12 };

function style(content: EditorContent) {
  const modern = content.settings.template === "modern";
  const size = sizes[content.settings.typography];
  return { modern, size, accent: accents[content.settings.accent], title: size * (modern ? 2.2 : 1.8), heading: size + 2 };
}

function textRuns(text: string) {
  const value = text.replace(/[\x00-\x08\x0b-\x1f\x7f]/gu, "");
  const runs: { text: string; link?: string }[] = [];
  let start = 0;
  for (const match of value.matchAll(/https?:\/\/[^\s<>"']+/giu)) {
    const link = match[0].replace(/[),.!?;:\]]+$/gu, "");
    const url = URL.canParse(link) ? new URL(link) : null;
    if (!url || url.username || url.password || !["http:", "https:"].includes(url.protocol)) continue;
    if (match.index > start) runs.push({ text: value.slice(start, match.index) });
    runs.push({ text: link, link: url.href });
    start = match.index + link.length;
  }
  if (start < value.length) runs.push({ text: value.slice(start) });
  return runs;
}

export function renderResumePdf(content: EditorContent) {
  const { modern, size, accent, title, heading } = style(content);
  return renderPdf(content.title, (doc) => {
    const write = (text: string, fontSize: number, color: string, align: "left" | "center" = "left") => {
      doc.fontSize(fontSize).fillColor(`#${color}`);
      writeUnicode(doc, text, { align, links: textRuns(text) });
    };
    const keep = (space: number) => {
      if (doc.y > doc.page.height - doc.page.margins.bottom - space) doc.addPage();
    };
    write(content.title, title, accent, modern ? "center" : "left");
    doc.moveDown(0.4);
    if (modern) {
      doc.strokeColor(`#${accent}`).lineWidth(1)
        .moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).stroke();
    }
    if (content.summary) {
      doc.moveDown(0.7);
      write("Summary", heading, accent);
      write(content.summary, size, "172A36");
    }
    for (const section of content.order) {
      if (!content.sections[section].length) continue;
      keep(3 * size + 20);
      doc.moveDown(0.7);
      write(sectionNames[section], heading, accent);
      doc.moveDown(0.25);
      for (const entry of content.sections[section]) {
        keep(size * (entry.details || entry.bullets.length ? 3 : 2));
        write(entry.name, size + 0.5, "172A36");
        if (entry.details) write(entry.details, size, "172A36");
        for (const bullet of entry.bullets) write(`• ${bullet}`, size, "172A36");
        doc.moveDown(0.35);
      }
    }
  }, false);
}

export async function renderResumeDocx(content: EditorContent) {
  const { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
  const { modern, size, accent, title, heading } = style(content);
  function runs(value: string, fontSize: number, color = "172A36", bold = false) {
    return textRuns(value).map(({ text, link }) => {
      const run = new TextRun({ text, font: "Arial", size: Math.round(fontSize * 2), color, bold, ...(link && { underline: {} }) });
      return link ? new ExternalHyperlink({ link, children: [run] }) : run;
    });
  }
  const paragraphs = [new Paragraph({
    heading: HeadingLevel.TITLE,
    alignment: modern ? AlignmentType.CENTER : AlignmentType.LEFT,
    spacing: { after: 140 }, keepNext: true,
    ...(modern && { border: { bottom: { style: BorderStyle.SINGLE, color: accent, size: 8, space: 5 } } }),
    children: runs(content.title, title, accent, true),
  })];
  if (content.summary) paragraphs.push(
    new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 160, after: 60 }, children: runs("Summary", heading, accent, true) }),
    new Paragraph({ children: runs(content.summary, size) }),
  );
  for (const section of content.order) {
    if (!content.sections[section].length) continue;
    paragraphs.push(new Paragraph({
      heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 160, after: 60 },
      children: runs(sectionNames[section], heading, accent, true),
    }));
    for (const entry of content.sections[section]) {
      paragraphs.push(new Paragraph({ keepNext: Boolean(entry.details || entry.bullets.length), children: runs(entry.name, size + 0.5, undefined, true) }));
      if (entry.details) paragraphs.push(new Paragraph({ spacing: { after: 60 }, children: runs(entry.details, size) }));
      for (const bullet of entry.bullets) paragraphs.push(new Paragraph({ bullet: { level: 0 }, children: runs(bullet, size) }));
    }
  }
  return Packer.toBuffer(new Document({
    title: content.title,
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: {
      top: 1160, bottom: 1160, left: 1080, right: 1080,
    } } }, children: paragraphs }],
  }));
}
