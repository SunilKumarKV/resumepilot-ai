"use client";

import { WorkspaceLink } from "./workspace-link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { destinations } from "../lib/workspace-destinations";

const descriptions: Record<string, string> = {
  "/dashboard": "Review your next step, recent activity, and saved comparisons.",
  "/resumes": "Upload, review, and compare your resume versions.",
  "/jobs": "Explore job listings and manage saved descriptions.",
  "/compare": "See how your resume matches a job’s requirements.",
  "/compare/versions": "Compare two reviewed resumes against the same job.",
  "/compare/workspace": "Rank your resume versions and tailor a draft for a job.",
  "/applications": "Track jobs from your shortlist through to a decision.",
  "/placement": "Find campus listings, manage saved searches, and review alerts.",
  "/placement/alerts": "Review matches and deadlines from your saved searches.",
  "/recommendations": "Find practice roles that match a reviewed resume.",
  "/recommendations/live": "Find open roles that match your resume and preferences.",
  "/profile": "Manage your career preferences and account.",
  "/career": "Set a career goal, review learning suggestions, and track progress.",
  "/interview-practice": "Practice role-specific questions and reveal answer guidance.",
};

function breadcrumbs(path: string) {
  if (path === "/dashboard") return [];
  const parents = destinations.filter(({ href }) => path.startsWith(`${href}/`) && href !== "/dashboard")
    .sort((a, b) => a.href.length - b.href.length);
  const placement = /^\/placement\/([^/]+)\/reports\//u.exec(path);
  return [
    { href: "/dashboard", label: "Dashboard" }, ...parents,
    ...(placement ? [{ href: `/placement/${placement[1]}`, label: "Coordinator workspace" }] : []),
  ];
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  const path = usePathname();
  const detail = description ?? descriptions[path] ?? (
    path.startsWith("/dashboard/") ? "Review the saved match score and evidence." :
      path.startsWith("/placement/live/") ? "Review the listing before tracking it or comparing your resume." :
      path.includes("/reports/") ? "Review the match summary shared with your placement cell." :
      path.startsWith("/placement/") ? "Manage listings, invitations, and shared reports for this cell." : undefined
  );
  return <header data-workspace-route={path} className="sticky top-0 z-20 mb-5 border-b border-border bg-surface pb-3 pt-3">
    <nav aria-label="Breadcrumb" className="mb-2 text-xs font-medium text-ink-muted">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {breadcrumbs(path).map(({ href, label }) => <li key={href} className="flex items-center gap-1.5">
          <WorkspaceLink href={href} className="hover:underline">{label}</WorkspaceLink>
          <ChevronRight aria-hidden="true" className="size-3" />
        </li>)}
        <li aria-current="page" className="min-w-0 wrap-anywhere text-ink">{title}</li>
      </ol>
    </nav>
    <div className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
      <div className="min-w-0">
        <h1 className="wrap-anywhere text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {detail && <p className="mt-1 text-sm text-ink-muted">{detail}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  </header>;
}
