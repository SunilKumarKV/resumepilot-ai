type Kind = "empty" | "missing" | "error" | "onboarding";

export function Illustration({ kind, className }: { kind: Kind; className?: string }) {
  return <svg viewBox="0 0 96 72" aria-hidden="true" focusable="false" className={className}>
    <ellipse cx="48" cy="59" rx="37" ry="8" fill="var(--tint)" />
    <g stroke="var(--border-strong)" strokeWidth="2" strokeLinecap="round">
      <path d="M13 28h8m-4-4v8m59-14h8m-4-4v8" />
    </g>
    <path d="M30 10h29l11 11v33a5 5 0 0 1-5 5H30a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5Z"
      fill="var(--surface)" stroke="var(--brand)" strokeWidth="2" />
    <path d="M59 10v11h11" fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" />
    {kind === "empty" && <>
      <path d="M33 33h23m-23 7h16" stroke="var(--border-strong)" strokeWidth="2" strokeLinecap="round" />
      <path d="M44 49h11l4 5h13l4-5h10v12a4 4 0 0 1-4 4H48a4 4 0 0 1-4-4Z"
        fill="var(--tint)" stroke="var(--link)" strokeWidth="2" strokeLinejoin="round" />
    </>}
    {kind === "missing" && <g fill="var(--tint)" stroke="var(--link)" strokeWidth="2.5" strokeLinecap="round">
      <circle cx="53" cy="41" r="13" /><path d="m63 51 13 12M49 41h8" />
    </g>}
    {kind === "error" && <>
      <path d="M59 30a3 3 0 0 1 5 0l16 27a3 3 0 0 1-3 5H46a3 3 0 0 1-3-5Z"
        fill="var(--surface)" stroke="var(--danger)" strokeWidth="2" />
      <path d="M61.5 42v8m0 5v1" stroke="var(--danger)" strokeWidth="2.5" strokeLinecap="round" />
    </>}
    {kind === "onboarding" && <g fill="none" stroke="var(--link)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m34 29 3 3 5-6m5 3h12m-25 13 3 3 5-6m5 3h12" />
      <circle cx="69" cy="55" r="10" fill="var(--tint)" /><path d="m65 55 3 3 5-6" />
    </g>}
  </svg>;
}
