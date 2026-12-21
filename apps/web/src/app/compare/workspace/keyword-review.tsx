"use client";

import { EvidenceChip } from "../../../components/ui/evidence-chip";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { InlineDiff } from "../../../components/ui/inline-diff";
import { candidateApi } from "../../../lib/candidate-api";

type Proposal = { keyword: string; question: string } | { keyword: string; original: string; suggested: string };
type Preview = { revision: string; proposals: Proposal[] };
type Decision = "accepted" | "rejected";

export function KeywordReview({ selection }: { selection: { resumeId: string; jobId: string; jobSource: string } }) {
  const [preview, setPreview] = useState<Preview>();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accepted = Object.entries(decisions).filter(([, choice]) => choice === "accepted").map(([keyword]) => keyword);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Keyword review could not be completed."); }
    finally { setBusy(false); }
  }

  return <section className="my-3 space-y-3 rounded-lg border border-border p-3" aria-labelledby="keyword-review-heading">
    <h3 id="keyword-review-heading" className="font-semibold">Review job keywords</h3>
    <Button variant="secondary" loading={busy} onClick={() => void run(async () => {
      setPreview(await candidateApi<Preview>("/keyword-insertion", "POST", selection));
      setDecisions({});
      setSaved("");
      setNotice("Keyword review is ready.");
    })}>Check keyword wording</Button>
    {error && <p role="alert" className="text-danger">{error}</p>}
    <p aria-live="polite" className="sr-only">{notice}</p>
    {preview?.proposals.length === 0 && <p>No unmatched keyword wording to review.</p>}
    {preview?.proposals.map((proposal) => <div key={proposal.keyword} className="space-y-2 break-words border-t border-border pt-2">
      <p className="font-semibold">{proposal.keyword}</p>
      {"question" in proposal ? <>
        <p>{proposal.question}</p>
        <EvidenceChip subject={proposal.keyword} note="No supporting Skills entry was returned for this keyword." />
      </> : <>
        <p>Skills · Evidence: {proposal.original} · {decisions[proposal.keyword] ?? "pending"}</p>
        <EvidenceChip subject={proposal.keyword} excerpts={[{ source: "Reviewed resume · Skills entry", excerpt: proposal.original }]} />
        <InlineDiff original={proposal.original} suggested={proposal.suggested} />
        {!saved && <div className="flex flex-wrap gap-2">
          {(["accepted", "rejected"] as const).map((choice) => <Button key={choice} variant="secondary" disabled={busy}
            aria-pressed={decisions[proposal.keyword] === choice} onClick={() => {
              setDecisions((current) => ({ ...current, [proposal.keyword]: choice }));
              setNotice(`${proposal.keyword} ${choice}.`);
            }}>{choice === "accepted" ? "Accept keyword" : "Reject keyword"}</Button>)}
        </div>}
      </>}
    </div>)}
    {preview && accepted.length > 0 && !saved && <Button disabled={busy} onClick={() => void run(async () => {
      const { id } = await candidateApi<{ id: string }>("/keyword-insertion/publish", "POST", {
        ...selection, revision: preview.revision, accepted,
      });
      setSaved(id);
      toast.success("Keyword wording saved in a new resume version.");
    })}>Save accepted keywords as a new version</Button>}
    {saved && <Link className="text-link underline" href={`/resume-editor?resumeId=${saved}`}>Open keyword version</Link>}
  </section>;
}
