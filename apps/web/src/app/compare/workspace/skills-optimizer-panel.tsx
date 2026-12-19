"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { candidateApi } from "../../../lib/candidate-api";

const labels = { required: "Required by this job", preferred: "Preferred by this job", other: "Other reviewed skills" };
type Preview = { original: string[]; revision: string; groups: {
  group: keyof typeof labels; skills: { name: string; details: string | null; bullets: string[] }[];
}[] };

export function SkillsOptimizerPanel({ selection }: { selection: { resumeId: string; jobId: string; jobSource: string } }) {
  const [preview, setPreview] = useState<Preview>();
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Skills review could not be completed."); }
    finally { setBusy(false); }
  }

  return <section className="my-3 space-y-3 rounded-lg border border-border p-3" aria-labelledby="skills-optimizer-heading">
    <h3 id="skills-optimizer-heading" className="font-semibold">Optimize skills order</h3>
    <Button variant="secondary" loading={busy} onClick={() => void run(async () => {
      setPreview(await candidateApi<Preview>("/skills-optimizer", "POST", selection));
      setSaved("");
    })}>Preview skills order</Button>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {preview && !preview.original.length && <p>No reviewed skills are available to organize.</p>}
    {!!preview?.original.length && <>
      <p className="break-words">Current order: {preview.original.join(", ")}</p>
      <div aria-label="Suggested skills order" role="group" className="space-y-2">
        {preview.groups.filter(({ skills }) => skills.length).map(({ group, skills }) => <div key={group}>
          <h4 className="font-semibold">{labels[group]}</h4>
          <ol className="list-decimal break-words ps-5">
            {skills.map(({ name, details, bullets }, index) => <li key={index}>
              {name}{details && <span> · {details}</span>}
              {!!bullets.length && <ul className="list-disc ps-5">{bullets.map((bullet, i) => <li key={i}>{bullet}</li>)}</ul>}
            </li>)}
          </ol>
        </div>)}
      </div>
      {!saved && <Button disabled={busy} onClick={() => void run(async () => {
        const { id } = await candidateApi<{ id: string }>("/skills-optimizer/publish", "POST", {
          ...selection, revision: preview.revision, accepted: true,
        });
        setSaved(id);
        toast.success("Reviewed skills saved in a new resume version.");
      })}>Accept skills order and save version</Button>}
    </>}
    {saved && <Link className="text-link underline" href={`/resume-editor?resumeId=${saved}`}>Open optimized version</Link>}
  </section>;
}
