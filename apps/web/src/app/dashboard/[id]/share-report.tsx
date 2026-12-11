"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass, readError } from "../../../components/form-feedback";
import { SharedReportSummary } from "../../placement/shared-summary";
import type { SharedSummary } from "../../placement/shared-summary";

type Destination = { id: string; name: string; shared: boolean };
type SharePreview = { preview: SharedSummary; cells: Destination[] };

export function ShareReport({ id }: { id: string }) {
  const router = useRouter();
  const [data, setData] = useState<SharePreview | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const endpoint = `/api/placement/reports/${id}/sharing`;

  async function request(path: string, method = "GET") {
    const response = await fetch(path, { method, cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return null;
    }
    if (!response.ok) {
      setError((await readError(response)).message);
      return null;
    }
    return response;
  }

  async function run(task: () => Promise<void>) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch {
      setError("Sharing settings could not be reached. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setData(null);
    await run(async () => {
      const response = await request(endpoint);
      if (response) setData(await response.json());
    });
  }

  async function share(cell: Destination) {
    await run(async () => {
      const response = await request(`${endpoint}/${cell.id}`, cell.shared ? "DELETE" : "PUT");
      if (!response) return;
      setData((current) => current && ({
        ...current, cells: current.cells.map((entry) => entry.id === cell.id ? { ...entry, shared: !cell.shared } : entry),
      }));
      setNotice(cell.shared ? `Access revoked for ${cell.name}.` : `Shared with ${cell.name}.`);
    });
  }

  return (
    <section className="mt-5 space-y-4">
      <button type="button" className={buttonClass} disabled={pending} aria-expanded={open} onClick={() => void toggle()}>
        {open ? "Close sharing settings" : "Share with Placement Cell"}
      </button>
      {pending && !data && <p role="status">Loading sharing settings…</p>}
      {error && open && <p role="alert" className="text-red-800">{error}</p>}
      {notice && open && <p role="status" className="text-teal-800">{notice}</p>}
      {open && data && (data.cells.length ? (
        <div className="space-y-4 rounded-lg border border-stone-300 p-4">
          <p>Active coordinators in the chosen cell can see this summary. The resume, contact details, and evidence excerpts stay private.</p>
          <SharedReportSummary summary={data.preview} />
          <ul className="space-y-2">
            {data.cells.map((cell) => <li key={cell.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{cell.name} · {cell.shared ? "Shared" : "Private"}</span>
              <button type="button" disabled={pending} className={buttonClass} onClick={() => void share(cell)}>
                {cell.shared ? `Revoke access for ${cell.name}` : `Share with ${cell.name}`}
              </button>
            </li>)}
          </ul>
        </div>
      ) : <p>Join a placement cell as a student to share this report.</p>)}
    </section>
  );
}
