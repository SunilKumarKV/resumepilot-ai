"use client";

import { BriefcaseBusiness, Columns2, FileText, GraduationCap, LayoutGrid, ListChecks } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/jobs", label: "Jobs", icon: BriefcaseBusiness },
  { href: "/compare", label: "Compare", icon: Columns2 },
  { href: "/applications", label: "Applications", icon: ListChecks },
  { href: "/placement", label: "Placement Cell", icon: GraduationCap },
];

function NavigationStatus() {
  const { pending } = useLinkStatus();
  return <span aria-live="polite" className="sr-only">{pending ? "Loading page…" : ""}</span>;
}

export function WorkspaceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace" className="grid grid-cols-3 gap-1.5 md:grid-cols-1 md:gap-1">
      {destinations.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link href={href} aria-current={active ? "page" : undefined} key={href}
            className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-2 text-center text-xs font-semibold sm:text-sm md:justify-start md:px-3 md:text-left ${
              active ? "bg-tint text-ink-strong" : "text-ink-muted hover:bg-surface"
            }`}>
            <Icon aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
            {label}<NavigationStatus />
          </Link>
        );
      })}
    </nav>
  );
}
