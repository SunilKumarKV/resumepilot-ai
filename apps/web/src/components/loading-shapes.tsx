import { cn } from "../lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg bg-surface-muted", className)} />;
}

export const layouts = {
  "Platform operations": { wide: true, description: "Account administration and service metrics.", hero: "", columns: "grid-cols-2 lg:grid-cols-4", cards: 4, height: "h-20" },
  "Career Assistant": { wide: true, hero: "h-40", columns: "grid-cols-1", cards: 2, height: "h-40" },
  "Application preparation": { wide: true, description: "Review a match and approve the AI steps you want to run.", hero: "", columns: "grid-cols-1", cards: 0, height: "" },
  "Account settings": { wide: false, hero: "h-20", columns: "grid-cols-1 sm:grid-cols-2", cards: 3, height: "h-40" },
  "Interview Practice": { wide: true, hero: "", columns: "grid-cols-1", cards: 0, height: "" },
  Recommendations: { wide: true, hero: "", columns: "grid-cols-1", cards: 0, height: "" },
  "Live recommendations": { wide: true, hero: "h-72 sm:h-52", columns: "grid-cols-1", cards: 2, height: "h-24" },
  "Resume data and privacy": { public: true, spacing: "space-y-5", hero: "", columns: "grid-cols-1", cards: 0, height: "" },
  "Shared resume": { public: true, spacing: "space-y-4", hero: "", columns: "grid-cols-1", cards: 0, height: "" },
  Dashboard: { wide: true, hero: "h-36", columns: "grid-cols-2 lg:grid-cols-4", cards: 4, height: "h-20" },
  Resumes: { wide: false, hero: "h-36", columns: "grid-cols-1", cards: 2, height: "h-14" },
  Jobs: { wide: true, hero: "h-72 sm:h-52", columns: "grid-cols-1 lg:grid-cols-2", cards: 2, height: "h-44" },
  Compare: { wide: true, hero: "", columns: "grid-cols-1 sm:grid-cols-2", cards: 2, height: "h-16" },
  Applications: { wide: true, hero: "h-20", columns: "grid-cols-1", cards: 2, height: "h-32" },
  "Cover letters": { wide: true, hero: "", columns: "grid-cols-1 lg:grid-cols-2", cards: 2, height: "h-48" },
  "Resume editor": { wide: true, hero: "h-16", columns: "grid-cols-1", cards: 6, height: "h-12" },
  Notifications: { wide: false, hero: "h-10", columns: "grid-cols-1", cards: 2, height: "h-24" },
  "Placement Cell": { wide: true, hero: "h-72 sm:h-52", columns: "grid-cols-1", cards: 2, height: "h-24" },
} as const;

export type LoadingTitle = keyof typeof layouts;

export function LoadingShape({ title }: { title: LoadingTitle }) {
  const layout = layouts[title];

  if (title === "Resume data and privacy") return <div className="space-y-5">
    <Skeleton className="h-5 w-44" />
    {[3, 6, 3].map((lines, index) => <div key={index} className="space-y-2">
      <Skeleton className="h-6 w-48 max-w-full" />
      {Array.from({ length: lines }, (_, line) => <Skeleton key={line} className={line === lines - 1 ? "h-4 w-2/3" : "h-4"} />)}
    </div>)}
  </div>;

  if (title === "Shared resume") return <div className="space-y-4">
    <Skeleton className="h-5 w-56 max-w-full" />
    <div className="space-y-5 rounded-xl border border-border p-5 sm:p-8">
      <Skeleton className="h-7 w-48 max-w-full" />
      {[0, 1, 2].map((section) => <div key={section} className="space-y-2">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-4" />
        <Skeleton className="h-4 w-3/4" />
      </div>)}
    </div>
  </div>;

  if (title === "Application preparation" || title === "Interview Practice") {
    const interview = title === "Interview Practice";
    return <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-border p-4">
        <Skeleton className="h-6 w-52 max-w-full" />
        <div className={cn("grid gap-3", interview && "sm:grid-cols-2")}>
          {[0, 1].map((field) => <div key={field} className="space-y-2">
            <Skeleton className="h-4 w-24" /><Skeleton className="h-10" />
          </div>)}
        </div>
        {interview && <Skeleton className="h-20" />}
        <Skeleton className="h-10 w-44 max-w-full" />
      </div>
      <Skeleton className={interview ? "h-36" : "h-24"} />
    </div>;
  }

  if (title === "Recommendations") return <div className="space-y-4">
    <Skeleton className="h-5 w-40" />
    <div className="space-y-2">
      <Skeleton className="h-5 w-28" /><Skeleton className="h-10" />
    </div>
    <Skeleton className="h-24" />
  </div>;

  return <div className="space-y-5">
    {title === "Platform operations" && <div className="space-y-4">
      <Skeleton className="h-8 max-w-xl" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((field) => <Skeleton key={field} className="h-12" />)}
      </div>
    </div>}
    {layout.hero && <Skeleton className={layout.hero} />}
    <div className={cn("grid gap-3", layout.columns)}>
      {Array.from({ length: layout.cards }, (_, index) => <Skeleton key={index} className={layout.height} />)}
    </div>
    {title === "Account settings" && <Skeleton className="h-32" />}
    {title === "Compare" && <Skeleton className="h-10 w-28" />}
    {(title === "Dashboard" || title === "Platform operations") && <Skeleton className="h-28" />}
  </div>;
}
