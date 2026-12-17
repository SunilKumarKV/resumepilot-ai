"use client";

import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { candidateApi } from "../../lib/candidate-api";

type Share = { id: string; createdAt: string; expiresAt: string; download: boolean };

export function ShareVersion({ id }: { id: string }) {
  const path = `/resume-editor/${id}/shares`;
  const [shares, setShares] = useState<Share[]>([]);
  const [hours, setHours] = useState(24);
  const [download, setDownload] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [issued, setIssued] = useState<{ id: string; url: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    void candidateApi<Share[]>(path).then((data) => { if (active) setShares(data); },
      (failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [path, reload]);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError("");
    setStatus("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not update sharing."); }
    finally { setPending(false); }
  }

  return <section aria-labelledby="share-version-title" className="space-y-3 rounded-xl border border-border p-4">
    <h2 id="share-version-title" className="text-lg font-semibold">Share saved version</h2>
    <p>The preview above shows the exact resume content recipients will see, including contact details you entered. Anyone with the link can open it until it expires or you revoke it.</p>
    <p className="text-sm text-ink-muted">The link opens this version only. Downloads are off unless you enable them. A downloaded copy can be kept after access ends.</p>
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Link expires after"><Select value={hours} disabled={pending} onChange={(event) => setHours(Number(event.target.value))}>
        <option value={1}>1 hour</option><option value={24}>24 hours</option><option value={168}>7 days</option>
      </Select></Field>
    </div>
    <label className="flex items-start gap-2"><input type="checkbox" checked={download} disabled={pending} onChange={(event) => setDownload(event.target.checked)} />Allow PDF and DOCX downloads</label>
    <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} />I reviewed the version and understand anyone with the link can view it.</label>
    <Button disabled={!confirmed || pending} onClick={() => void run(async () => {
      const { token, ...share } = await candidateApi<Share & { token: string }>(path, "POST", { hours, download, confirmed });
      setShares((items) => [share, ...items]);
      setIssued({ id: share.id, url: `${window.location.origin}/shared-resume#${token}` });
      setConfirmed(false);
      setStatus("Share link created. Copy it now to keep it.");
    })}>Create share link</Button>
    {issued && <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1"><Field label="New share link"><Input value={issued.url} readOnly onFocus={(event) => event.target.select()} /></Field></div>
      <Button variant="secondary" onClick={() => void run(async () => {
        await navigator.clipboard.writeText(issued.url);
        setStatus("Share link copied.");
      })}>Copy link</Button>
    </div>}
    {error && <div role="alert" className="text-danger">{error} <Button variant="ghost" size="sm" onClick={() => { setError(""); setReload((value) => value + 1); }}>Reload links</Button></div>}
    <p role="status" className="text-sm">{pending ? "Updating sharing…" : status}</p>
    <h3 className="font-semibold">Active links</h3>
    {shares.length ? <ul className="space-y-2">{shares.map((share) => <li key={share.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2 text-sm">
      <div><p>Expires <time dateTime={share.expiresAt}>{new Date(share.expiresAt).toLocaleString()}</time></p>
        <p>{share.download ? "View and download" : "View only"}</p></div>
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => void run(async () => {
        await candidateApi(`${path}/${share.id}/revoke`, "POST");
        setShares((items) => items.filter(({ id }) => id !== share.id));
        if (issued?.id === share.id) setIssued(undefined);
        setStatus("Share link revoked.");
      })}>Revoke link</Button>
    </li>)}</ul> : <p className="text-sm text-ink-muted">There are no active links.</p>}
  </section>;
}
