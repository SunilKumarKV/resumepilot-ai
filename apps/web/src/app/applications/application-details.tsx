"use client";

import { Dialog } from "../../components/ui/dialog";
import { useId, useState, type ReactNode } from "react";
import { buttonClass, inputClass, readError } from "../../components/form-feedback";
import { expireSession } from "../../lib/session-feedback";

export const outcomes = { offer_received: "Offer Received", rejected: "Rejected", withdrawn: "Withdrawn" } as const;
export type Outcome = keyof typeof outcomes;
type Interview = { local: string; timezone: string; notes: string };
export type ApplicationDetails = {
  id: string; outcome: Outcome | null;
  interviewAt: string | null; interviewTimezone: string | null; interviewNotes: string | null;
};
export type ApplicationDetailsPatch = { outcome?: Outcome | null; interview?: Interview | null };
type HistoryEvent = { id: string; kind: string; createdAt: string; details: { from?: string | null; to?: string | null } };

function localTime(instant: string, timezone: string) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function historyLabel({ kind, details }: HistoryEvent) {
  if (kind === "outcome") return details.to ? `Outcome recorded: ${outcomes[details.to as Outcome]}` : "Outcome cleared";
  if (kind === "stage") return `Stage changed to ${details.to?.replaceAll("_", " ")}`;
  if (kind === "resume") return "Resume selection changed";
  if (details.to) return `Interview ${details.from ? "rescheduled or updated" : "scheduled"} for ${new Date(details.to).toLocaleString()}`;
  return "Interview canceled";
}

export function ApplicationFollowUp({ item, busy, onUpdate }: {
  item: ApplicationDetails; busy: boolean; onUpdate: (patch: ApplicationDetailsPatch) => void;
}) {
  const id = useId();
  const [history, setHistory] = useState<HistoryEvent[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(false);
  async function loadHistory() {
    setLoading(true);
    setHistoryError("");
    try {
      const response = await fetch(`/api/applications/${item.id}/history`);
      if (response.status === 401) { expireSession(); return; }
      if (!response.ok) { setHistoryError((await readError(response)).message); return; }
      setHistory(await response.json() as HistoryEvent[]);
    } catch {
      setHistoryError("Could not open application history. Try again.");
    } finally {
      setLoading(false);
    }
  }
  const timezone = item.interviewTimezone ?? "";
  return <details className="mt-4">
    <summary className="cursor-pointer font-medium">Interview and outcome</summary>
    <div className="mt-3">
      <label className="block font-medium" htmlFor={`${id}-outcome`}>Confirmed outcome</label>
      <select id={`${id}-outcome`} className={inputClass} value={item.outcome ?? ""} disabled={busy}
        onChange={(event) => { setHistory(null); onUpdate({ outcome: (event.target.value || null) as Outcome | null }); }}>
        <option value="">No outcome recorded</option>
        {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <form className="mt-3" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setHistory(null);
      onUpdate({ interview: { local: String(fields.get("local")), timezone: String(fields.get("zone")), notes: String(fields.get("notes")) } });
    }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-2" key={JSON.stringify([item.interviewAt, timezone, item.interviewNotes])}>
        <legend className="font-medium">Interview schedule</legend>
        <label htmlFor={`${id}-date`}>Interview date and time</label>
        <input id={`${id}-date`} className={`${inputClass} min-w-0`} name="local" type="datetime-local" required
          defaultValue={item.interviewAt && timezone ? localTime(item.interviewAt, timezone) : ""} />
        <label htmlFor={`${id}-zone`}>Interview timezone</label>
        <input id={`${id}-zone`} className={inputClass} name="zone" defaultValue={timezone}
          required maxLength={80} placeholder="Asia/Kolkata" aria-describedby={`${id}-zone-hint`} />
        <span id={`${id}-zone-hint`} className="text-sm text-ink-muted">Use a timezone name such as Asia/Kolkata or UTC.</span>
        <label htmlFor={`${id}-notes`}>Private interview notes (optional)</label>
        <textarea id={`${id}-notes`} className={inputClass} name="notes" maxLength={2_000}
          defaultValue={item.interviewNotes ?? ""} />
        <div className="flex flex-wrap items-center gap-3">
          <button className={buttonClass} type="submit">{item.interviewAt ? "Update interview" : "Schedule interview"}</button>
          {item.interviewAt && <button className="font-semibold text-danger hover:underline" type="button"
            onClick={() => {
              if (!window.confirm("Cancel this interview and clear its reminder?")) return;
              setHistory(null);
              onUpdate({ interview: null });
            }}>Cancel interview</button>}
        </div>
      </fieldset>
    </form>
    <div className="mt-3 grid gap-2">
      <button className={buttonClass} type="button" disabled={loading || busy} onClick={() => void loadHistory()}>
        {loading ? "Loading history…" : history ? "Refresh application history" : "Load application history"}
      </button>
      {historyError && <p role="alert" className="text-danger">{historyError}</p>}
      {history?.length === 0 && <p className="text-sm">Changes to this application will appear here.</p>}
      {history && history.length > 0 && <ol className="space-y-2 text-sm">{history.map((entry) => (
        <li key={entry.id} className="border-t border-border pt-2">
          <p>{historyLabel(entry)}</p>
          <time dateTime={entry.createdAt} className="text-ink-muted">{new Date(entry.createdAt).toLocaleString()}</time>
        </li>
      ))}</ol>}
    </div>
  </details>;
}

export function ApplicationDetailsDrawer({ item, title, company, stage, resume, close, mobile, children }: {
  item: ApplicationDetails; title: string; company: string | null; stage: string;
  resume: string; close: () => void; mobile?: boolean; children?: ReactNode;
}) {
  const { interviewAt, interviewTimezone, interviewNotes, outcome } = item;
  return <Dialog open onOpenChange={close} title="Application details" description={title} placement={mobile ? "bottom" : "side"}>
    <dl className="space-y-3 text-sm">
      {company && <div><dt className="font-semibold">Company</dt><dd className="wrap-anywhere">{company}</dd></div>}
      <div><dt className="font-semibold">Current stage</dt><dd>{stage}</dd></div>
      <div><dt className="font-semibold">Linked resume</dt><dd className="wrap-anywhere">{resume}</dd></div>
      <div><dt className="font-semibold">Recorded outcome</dt><dd>{outcome ? outcomes[outcome] : "No outcome recorded"}</dd></div>
      <div><dt className="font-semibold">Scheduled interview</dt>
        <dd>{interviewAt && interviewTimezone ? <time dateTime={interviewAt}>
          {localTime(interviewAt, interviewTimezone).replace("T", " ")} · {interviewTimezone}
        </time> : "No interview scheduled"}</dd>
      </div>
      {interviewNotes && <div><dt className="font-semibold">Interview notes</dt>
        <dd className="whitespace-pre-wrap wrap-anywhere">{interviewNotes}</dd>
      </div>}
    </dl>
    {children}
  </Dialog>;
}
