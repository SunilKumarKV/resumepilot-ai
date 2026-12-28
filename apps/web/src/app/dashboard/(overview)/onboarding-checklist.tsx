"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CheckCircle2, Circle, X } from "lucide-react";
import { dismissOnboarding, onboardingSnapshot, subscribeOnboarding } from "../../../lib/onboarding-progress";
import { linkClass } from "../../../components/form-feedback";
import { Illustration } from "../../../components/illustrations/illustration";
import { Button } from "../../../components/ui/button";

export function OnboardingChecklist({ accountId, resumeUploaded, profileComplete, savedAnalysis, sampleEnabled = false }: {
  accountId: string; resumeUploaded: boolean; profileComplete: boolean; savedAnalysis: boolean; sampleEnabled?: boolean;
}) {
  const flags = useSyncExternalStore(subscribeOnboarding, () => onboardingSnapshot(accountId), () => 0);
  const items = [
    { label: "Upload resume", href: "/resumes#resume-file", complete: resumeUploaded },
    { label: "Complete profile", href: "/profile", complete: profileComplete },
    { label: "Run first comparison", href: "/compare", complete: savedAnalysis || (flags & 1) !== 0 },
  ];
  const count = items.filter(({ complete }) => complete).length;
  if (count === items.length || (flags & 2) !== 0) return null;

  return <section aria-labelledby="onboarding-title" className="min-w-0 rounded-ui-panel border border-border bg-surface-muted p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2">
        <Illustration kind="onboarding" className="h-9 w-12 shrink-0" />
        <h2 id="onboarding-title" className="text-xl font-semibold">Getting started</h2>
      </div>
      <Button variant="ghost" size="sm" aria-label="Dismiss getting started" onClick={() => dismissOnboarding(accountId)}>
        <X aria-hidden="true" className="size-4" />
      </Button>
    </div>
    <label htmlFor="onboarding-progress" className="text-sm font-medium">{count} of {items.length} steps complete</label>
    <progress id="onboarding-progress" max={items.length} value={count} className="mt-2 block w-full accent-brand" />
    <ul className="my-3 space-y-2">
      {items.map(({ label, href, complete }) => <li key={href} className="flex flex-wrap items-center gap-2 text-sm">
        {complete ? <CheckCircle2 aria-hidden="true" className="size-4 text-link" /> : <Circle aria-hidden="true" className="size-4 text-ink-muted" />}
        {complete ? <><span>{label}</span><span className="text-ink-muted">· Complete</span></> :
          <Link href={href} className={linkClass}>{label}</Link>}
      </li>)}
    </ul>
    <p className="text-sm text-ink-muted">The profile step uses a target role and experience level.</p>
    {sampleEnabled && <Link href="/sample-comparison" className={`${linkClass} mt-2 inline-block text-sm`}>Try a guided sample comparison</Link>}
  </section>;
}
