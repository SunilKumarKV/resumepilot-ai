import {
  Bell, BriefcaseBusiness, Columns2, FileText, GraduationCap, LayoutGrid,
  ListChecks, MessagesSquare, Search, Sparkles, UserRound, type LucideIcon,
} from "lucide-react";

export type Destination = { href: string; label: string; icon: LucideIcon };

export const mainDestinations: Destination[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/jobs", label: "Jobs", icon: BriefcaseBusiness },
  { href: "/applications", label: "Applications", icon: ListChecks },
];

export const moreDestinations: Destination[] = [
  { href: "/compare", label: "Compare", icon: Columns2 },
  { href: "/recommendations", label: "Recommendations", icon: Sparkles },
  { href: "/recommendations/live", label: "Live recommendations", icon: Search },
  { href: "/interview-practice", label: "Interview Practice", icon: MessagesSquare },
  { href: "/placement", label: "Placement Cell", icon: GraduationCap },
  { href: "/placement/alerts", label: "Job alerts inbox", icon: Bell },
  { href: "/profile", label: "Career profile", icon: UserRound },
];

export const destinations = [...mainDestinations, ...moreDestinations];

export function currentDestination(path: string) {
  if (path.startsWith("/placement/live/")) return "/jobs";
  return destinations.filter(({ href }) => path === href || path.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
