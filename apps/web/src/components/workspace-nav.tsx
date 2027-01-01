"use client";

import { Ellipsis, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useLinkStatus } from "next/link";
import { WorkspaceLink } from "./workspace-link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { currentDestination, destinations, mainDestinations, moreDestinations, type Destination } from "../lib/workspace-destinations";
import { cn } from "../lib/cn";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Tooltip } from "./ui/tooltip";

const collapseKey = "resumepilot:sidebar-collapsed";
const collapseEvent = "resumepilot:sidebar-changed";
let inMemory: boolean | undefined;

function readCollapsed() {
  if (inMemory !== undefined) return inMemory;
  try { return localStorage.getItem(collapseKey) === "true"; }
  catch { return false; }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(collapseEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(collapseEvent, callback);
  };
}

function setCollapsed(value: boolean) {
  try {
    localStorage.setItem(collapseKey, String(value));
    inMemory = undefined;
  } catch { inMemory = value; }
  window.dispatchEvent(new Event(collapseEvent));
}

function NavigationStatus() {
  const { pending } = useLinkStatus();
  return <span aria-live="polite" className="sr-only">{pending ? "Loading page…" : ""}</span>;
}

function DestinationLink({ item, current, collapsed, mobile = false, onClick }: {
  item: Destination; current: boolean; collapsed?: boolean; mobile?: boolean; onClick?: () => void;
}) {
  const Icon = item.icon;
  const link = <WorkspaceLink href={item.href} aria-current={current ? "page" : undefined} aria-label={item.label}
    onClick={onClick} className={cn(
      "flex min-h-11 min-w-0 items-center gap-2 rounded-lg font-semibold",
      mobile ? "flex-col justify-center gap-1 py-1 text-[0.6875rem]" : "px-3 py-2 text-sm",
      collapsed && "w-11 justify-center px-0",
      current ? "bg-tint text-ink-strong" : "text-ink-muted hover:bg-surface-hover",
    )}>
    <Icon aria-hidden="true" className="size-4 shrink-0" />
    {!collapsed && item.label}
    <NavigationStatus />
  </WorkspaceLink>;
  return collapsed ? <Tooltip text={item.label}>{link}</Tooltip> : link;
}

export function WorkspaceNav() {
  const pathname = usePathname();
  const active = currentDestination(pathname);
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const [morePath, setMorePath] = useState<string | null>(null);
  const more = morePath === pathname;

  return <>
    <aside className="hidden md:sticky md:top-4 md:z-25 md:block">
      <div className={cn("rounded-xl border border-border bg-surface p-1.5", collapsed && "w-fit")}>
        <Button variant="ghost" size="sm" className={cn("mb-1 min-h-11", collapsed ? "w-11 px-0" : "w-full justify-start")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls="workspace-sidebar"
          onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" className="size-4" /> :
            <><PanelLeftClose aria-hidden="true" className="size-4" /> Collapse</>}
        </Button>
        <nav aria-label="Workspace" id="workspace-sidebar" className="grid gap-1">
          {destinations.map((item) => <DestinationLink key={item.href} item={item} current={active === item.href} collapsed={collapsed} />)}
        </nav>
      </div>
    </aside>
    <nav aria-label="Workspace" className="mobile-workspace-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-0.5 border-t border-border bg-surface px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg md:hidden">
      {mainDestinations.map((item) => <DestinationLink key={item.href} item={item} current={active === item.href || (item.href === "/jobs" && pathname.startsWith("/recommendations"))} mobile />)}
      <button type="button" aria-haspopup="dialog" aria-expanded={more} onClick={() => setMorePath(pathname)}
        className={cn("flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg py-1 text-[0.6875rem] font-semibold",
          moreDestinations.some(({ href }) => href === active) ? "bg-tint text-ink-strong" : "text-ink-muted hover:bg-surface-hover")}>
        <Ellipsis aria-hidden="true" className="size-4" /> More
      </button>
    </nav>
    <Dialog open={more} onOpenChange={(open) => setMorePath(open ? pathname : null)} title="More destinations" placement="bottom">
      <nav aria-label="More workspace destinations" className="grid gap-1">
        {moreDestinations.map((item) => <DestinationLink key={item.href} item={item} current={active === item.href} onClick={() => { if (active === item.href && pathname === item.href) setMorePath(null); }} />)}
      </nav>
    </Dialog>
  </>;
}
