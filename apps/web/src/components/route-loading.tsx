import { AccountLayout } from "./account-layout";
import { cn } from "../lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg bg-surface-muted", className)} />;
}

const layouts = {
  Dashboard: { wide: true, hero: "h-36", columns: "grid-cols-2 lg:grid-cols-4", cards: 4, height: "h-20" },
  Resumes: { wide: false, hero: "h-36", columns: "grid-cols-1", cards: 2, height: "h-14" },
  Jobs: { wide: true, hero: "h-24", columns: "grid-cols-1", cards: 3, height: "h-16" },
  Compare: { wide: true, hero: "", columns: "grid-cols-1 sm:grid-cols-2", cards: 2, height: "h-16" },
  Applications: { wide: true, hero: "h-20", columns: "grid-cols-1", cards: 2, height: "h-32" },
  "Cover letters": { wide: true, hero: "", columns: "grid-cols-1 lg:grid-cols-2", cards: 2, height: "h-48" },
  "Resume editor": { wide: true, hero: "h-16", columns: "grid-cols-1", cards: 6, height: "h-12" },
  Notifications: { wide: false, hero: "h-10", columns: "grid-cols-1", cards: 2, height: "h-24" },
  "Placement Cell": { wide: true, hero: "h-72 sm:h-52", columns: "grid-cols-1", cards: 2, height: "h-24" },
} as const;

export function RouteLoading({ title }: { title: keyof typeof layouts }) {
  const layout = layouts[title];
  return <AccountLayout title={title} wide={layout.wide}>
    <p role="status" className="sr-only">Loading {title}…</p>
    <div aria-hidden="true" className="space-y-5">
      {layout.hero && <Skeleton className={layout.hero} />}
      <div className={cn("grid gap-3", layout.columns)}>
        {Array.from({ length: layout.cards }, (_, index) => <Skeleton key={index} className={layout.height} />)}
      </div>
      {title === "Compare" && <Skeleton className="h-10 w-28" />}
      {title === "Dashboard" && <Skeleton className="h-28" />}
    </div>
  </AccountLayout>;
}
