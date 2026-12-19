import { randomUUID } from "node:crypto";
import { z } from "zod";
import { profileBullets, review, sections } from "../analysis/schema.js";
import type { Prisma } from "../generated/prisma/client.js";
import { editorContent, editorText, type EditorContent } from "./document-input.js";

type EditorResume = {
  fileName: string;
  tailoring: unknown;
  editorSnapshot: unknown;
  editorDraft: unknown;
  analysis: { extraction: unknown; edits: unknown } | null;
};
const metadata = { id: true, fileName: true, createdAt: true } as const;

const approvedTailoring = z.object({ suggestions: z.array(z.object({
  kind: z.enum(["summary", "bullet"]), factId: z.string().optional(), text: z.string().max(500),
})).max(4) });

export function editorFromProfile(resume: EditorResume) {
  const { profile } = review(resume.analysis?.extraction, resume.analysis?.edits);
  const approved = approvedTailoring.safeParse(resume.tailoring);
  const suggestions = approved.success ? approved.data.suggestions : [];
  return editorContent.parse({
    title: resume.fileName.replace(/\.(?:pdf|docx)$/iu, "").slice(0, 120) || "Resume",
    summary: suggestions.find(({ kind }) => kind === "summary")?.text ?? "",
    sections: Object.fromEntries(sections.map((section) => [section, profile[section].slice(0, 24).map((entry) => ({
      name: entry.name, details: entry.details,
      bullets: [...suggestions.filter(({ kind, factId, text }) => kind === "bullet" && factId === `${section}:${entry.id}` && text.length <= 350)
        .map(({ text }) => text), ...profileBullets(entry)].slice(0, 12),
    }))])),
  });
}

export function resumeEditorContent(resume: EditorResume) {
  const stored = resume.editorSnapshot ?? resume.editorDraft;
  return stored ? editorContent.parse(stored) : editorFromProfile(resume);
}

export async function createResumeSnapshot(db: Prisma.TransactionClient, userId: string, rootId: string, content: EditorContent) {
  const text = editorText(content);
  const edits = Object.fromEntries(sections.map((section) => [section, {
    hidden: [], entries: content.sections[section].map(({ name, details, bullets }) => ({
      id: randomUUID(), name, details: details ?? bullets[0]?.slice(0, 180) ?? null,
      ...(section === "projects" && { approvedBullets: bullets }),
    })),
  }]));
  return db.resume.create({
    data: { userId, sourceResumeId: rootId, fileName: `${content.title}.pdf`,
      fileSize: Buffer.byteLength(text), extractedText: text, editorSnapshot: content, analysis: { create: { edits } } },
    select: metadata,
  });
}
