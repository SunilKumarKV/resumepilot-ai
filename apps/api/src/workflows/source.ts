import { ConflictException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { comparisonJob, ownedResume } from "../matching/comparison.js";

export type WorkflowResume = NonNullable<Awaited<ReturnType<typeof ownedResume>>>;
export type WorkflowJob = NonNullable<Awaited<ReturnType<typeof comparisonJob>>>;

export function workflowRevision(resumeId: string, jobId: string, resume: WorkflowResume, job: WorkflowJob) {
  return createHash("sha256").update(JSON.stringify([
    resumeId, jobId, resume.fileName, resume.editorRevision, resume.analysis, job,
  ])).digest("hex");
}

export function requireWorkflowRevision(revision: string, resumeId: string, jobId: string, resume: WorkflowResume, job: WorkflowJob) {
  if (resume.archivedAt || resume.builderDraft || workflowRevision(resumeId, jobId, resume, job) !== revision) {
    throw new ConflictException({ code: "workflow_source_changed", message: "Review the updated resume or job before continuing." });
  }
}
