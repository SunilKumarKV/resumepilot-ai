"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/resumes", label: "Resumes", icon: "▤" },
  { href: "/jobs", label: "Jobs", icon: "▣" },
  { href: "/compare", label: "Compare", icon: "≍" },
  { href: "/applications", label: "Applications", icon: "☷" },
  { href: "/placement", label: "Placement Cell", icon: "◇" },
];

function NavigationStatus() {
  const { pending } = useLinkStatus();
  return <span aria-live="polite" className="sr-only">{pending ? "Loading page…" : ""}</span>;
}

export function WorkspaceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace" className="grid grid-cols-3 gap-1.5 md:grid-cols-1 md:gap-1">
      {destinations.map(({ href, label, icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link href={href} aria-current={active ? "page" : undefined} key={href}
            className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-2 text-center text-xs font-semibold sm:text-sm md:justify-start md:px-3 md:text-left ${
              active ? "bg-[#dfead9] text-[#143b2b]" : "text-[#355044] hover:bg-white"
            }`}>
            <span aria-hidden="true" className="hidden w-5 shrink-0 text-center text-base sm:inline">{icon}</span>
            {label}<NavigationStatus />
          </Link>
        );
      })}
    </nav>
  );
}
