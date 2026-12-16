"use client";

import { toast } from "sonner";
import { EmptyState } from "../../../components/ui/empty-state";

import { expireSession } from "../../../lib/session-feedback";

import { useState } from "react";
import type { FormEvent } from "react";
import { buttonClass, inputClass, linkClass, readError } from "../../../components/form-feedback";
import type { FormError } from "../../../components/form-feedback";
import { JobForm } from "../../jobs/job-form";
import type { JobFields } from "../../jobs/job-form";
import type { CampusJob } from "../placement-api";

export type Invitation = { id: string; email: string; expiresAt: string; redeemedAt: string | null; revokedAt: string | null };
export type Student = { id: string; displayName: string };
const inviteDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function CoordinatorWorkspace({ cellId, initialJobs, initialInvites, initialStudents, loadedAt }: {
  cellId: string; initialJobs: CampusJob[]; initialInvites: Invitation[]; initialStudents: Student[]; loadedAt: string;
}) {
  const [jobs, setJobs] = useState(initialJobs);
  const [invites, setInvites] = useState(initialInvites);
  const [students, setStudents] = useState(initialStudents);
  const [editor, setEditor] = useState<"new" | CampusJob | null>(null);
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState<{ id: string; link: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [notice, setNotice] = useState("");
  const base = `/api/placement/cells/${cellId}`;

  async function run(path: string, method: string, body?: object): Promise<Response | null> {
    setPending(true);
    setError(null);
    setNotice("");
    try {
      const response = await fetch(`${base}${path}`, {
        method, ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      if (response.status === 401) expireSession();
      else if (!response.ok) setError(await readError(response));
      else return response;
    } catch {
      setError({ message: "The request could not be completed. Try again." });
    } finally {
      setPending(false);
    }
    return null;
  }

  async function updateJob(fields: JobFields) {
    const response = editor && editor !== "new"
      ? await run(`/jobs/${editor.id}`, "PUT", fields) : await run("/jobs", "POST", fields);
    if (!response) return;
    const job: CampusJob = await response.json();
    setJobs((current) => [job, ...current.filter(({ id }) => id !== job.id)]);
    setEditor(null);
    setNotice("Campus listing saved.");
    toast.success("Listing details saved.");
  }

  async function changeStatus(job: CampusJob, status: "published" | "closed" | "archived") {
    const response = await run(`/jobs/${job.id}/status`, "PATCH", { status });
    if (!response) return;
    const updated: CampusJob = await response.json();
    setJobs((current) => current.map((entry) => entry.id === job.id ? updated : entry));
    setNotice(`Campus listing ${status}.`);
  }

  async function makeInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await run("/invitations", "POST", { email });
    if (!response) return;
    const { token, ...created }: Invitation & { token: string } = await response.json();
    setInvites((current) => [created, ...current]);
    setInvite({ id: created.id, link: `${window.location.origin}/placement/join#token=${token}` });
    setEmail("");
    setNotice("Invitation created.");
    toast.success("Invitation link ready.");
  }

  async function revoke(id: string) {
    if (!await run(`/invitations/${id}`, "DELETE")) return;
    setInvites((current) => current.map((item) => item.id === id ? { ...item, revokedAt: new Date().toISOString() } : item));
    setInvite((current) => current?.id === id ? null : current);
    setNotice("Invitation revoked.");
    toast.success("Invitation access removed.");
  }

  async function removeStudent(student: Student) {
    if (!window.confirm(`Remove ${student.displayName} from this placement cell?`)) return;
    if (!await run(`/students/${student.id}`, "DELETE")) return;
    setStudents((current) => current.filter(({ id }) => id !== student.id));
    setNotice("Student membership removed.");
    toast.success("Student removed from the cell.");
  }

  return (
    <>
      {notice && <p role="status" className="mt-4 text-link">{notice}</p>}
      {error && <p role="alert" className="mt-4 text-danger">{error.message}</p>}
      <section className="mt-6 space-y-3" aria-labelledby="campus-listings-title">
        <h2 id="campus-listings-title" className="text-xl font-semibold">Campus listings</h2>
        <button type="button" className={buttonClass} disabled={pending} onClick={() => { setEditor("new"); setError(null); }}>
          Create campus listing
        </button>
        {editor && <JobForm key={editor === "new" ? editor : editor.id} job={editor === "new" ? undefined : editor}
          campus={editor === "new" ? {} : editor} saving={pending} error={error?.fields ? error : null} onSave={updateJob} onClose={() => setEditor(null)} />}
        {!jobs.length && !editor && <EmptyState message="This cell has no campus listings." action={{ label: "Create a listing", onClick: () => setEditor("new") }} />}
        <ul className="space-y-2">
          {jobs.map((job) => <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-strong p-3">
            <span>{job.title} · {job.status}</span>
            <div className="flex gap-3">
              <button type="button" className={linkClass} disabled={pending} onClick={() => { setEditor(job); setError(null); }}>Edit</button>
              {job.status === "published" ? <button type="button" className={linkClass} disabled={pending}
                onClick={() => void changeStatus(job, "closed")}>Close</button> :
                <button type="button" className={linkClass} disabled={pending} onClick={() => void changeStatus(job, "published")}>Publish</button>}
              {job.status !== "archived" && <button type="button" className={linkClass} disabled={pending}
                onClick={() => void changeStatus(job, "archived")}>Archive</button>}
            </div>
          </li>)}
        </ul>
      </section>
      <section className="mt-6 space-y-3" aria-labelledby="invites-title">
        <h2 id="invites-title" className="text-xl font-semibold">Student invitations</h2>
        <form className="space-y-2" onSubmit={(event) => void makeInvite(event)}>
          <label className="block font-medium" htmlFor="student-email">Student email</label>
          <input id="student-email" className={inputClass} type="email" required maxLength={254}
            value={email} onChange={(event) => setEmail(event.target.value)} />
          {error?.fields?.email && <p className="text-danger">{error.fields.email}</p>}
          <button type="submit" className={buttonClass} disabled={pending}>Create invitation</button>
        </form>
        {invite && <div className="rounded-lg border border-border-strong p-3">
          <label htmlFor="invitation-link" className="font-medium">Invitation link</label>
          <input id="invitation-link" className={inputClass} readOnly value={invite.link} onFocus={(event) => event.target.select()} />
          <p className="mt-1 text-sm">Send the link privately to the invited student. It expires in 48 hours.</p>
          <button type="button" className={`${buttonClass} mt-2`} onClick={async () => {
            try {
              await navigator.clipboard.writeText(invite.link);
              toast.success("Invitation link copied.");
            } catch {
              toast.error("Could not copy the link. Select the invitation link to copy it.");
            }
          }}>Copy invitation link</button>
        </div>}
        {!invites.length && <EmptyState message="There are no student invitations." action={{ label: "Invite a student", href: "#student-email" }} />}
        <ul className="space-y-2">
          {invites.map((item) => {
            const expired = item.expiresAt <= loadedAt;
            const state = item.redeemedAt ? "Redeemed" : item.revokedAt ? "Revoked" : expired ? "Expired" : "Unused";
            return <li key={item.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-border-strong p-3">
              <span>{item.email} · {state} · Expires {inviteDate.format(new Date(item.expiresAt))} UTC</span>
              {state === "Unused" && <button type="button" className={linkClass} disabled={pending} onClick={() => void revoke(item.id)}>Revoke invitation</button>}
            </li>;
          })}
        </ul>
      </section>
      <section className="mt-6 space-y-3" aria-labelledby="student-memberships">
        <h2 id="student-memberships" className="text-xl font-semibold">Student memberships</h2>
        {!students.length && <EmptyState message="No students have joined yet." action={{ label: "Invite a student", href: "#student-email" }} />}
        <ul className="space-y-2">
          {students.map((student) => <li key={student.id} className="flex flex-wrap justify-between gap-2">
            <span>{student.displayName}</span>
            <button type="button" className={linkClass} disabled={pending} onClick={() => void removeStudent(student)}>Remove member</button>
          </li>)}
        </ul>
      </section>
    </>
  );
}
