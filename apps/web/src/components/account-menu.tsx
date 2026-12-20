"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { toast } from "sonner";
import { cycleTabFocus } from "./ui/focus-cycle";
import { Button } from "./ui/button";
import { buttonStyles } from "./ui/styles";
import { MotionToggle } from "./motion-provider";
import { ThemeToggle } from "./theme-toggle";

export function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [unread, setUnread] = useState(0);
  const [adminPath, setAdminPath] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const open = openPath === pathname;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/profile", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const { displayName } = await response.json();
        if (typeof displayName === "string") setName(displayName.trim());
      }).catch(() => {});
    return () => controller.abort();
  }, [pathname]);

  useEffect(() => {
    const controller = new AbortController();
    function refresh() {
      void fetch("/api/notifications", { cache: "no-store", signal: controller.signal }).then(async (response) => {
        if (response.ok) {
          const { unread: count } = await response.json();
          if (typeof count === "number") setUnread(count);
        }
      }).catch(() => {});
    }
    refresh();
    window.addEventListener("notifications-updated", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("notifications-updated", refresh);
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch("/api/admin/access", { signal: controller.signal, cache: "no-store" })
      .then((response) => setAdminPath(response.ok ? pathname : null)).catch(() => {});
    return () => controller.abort();
  }, [open, pathname]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpenPath(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpenPath(null);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function signOut() {
    setPending(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign-out failed");
      setOpenPath(null);
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Try again.");
    } finally {
      setPending(false);
    }
  }

  const initials = name.split(/\s+/u).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join("").toLocaleUpperCase();
  return <div ref={container} className="relative" onKeyDown={open ? cycleTabFocus : undefined} onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpenPath(null);
  }}>
    <button ref={trigger} type="button" aria-label={initials ? `${initials} Account menu` : "Account menu"} aria-describedby={unread ? `${id}-unread` : undefined} aria-expanded={open} aria-controls={open ? id : undefined}
      className="grid size-10 place-items-center rounded-full border border-field-border bg-tint text-sm font-semibold text-ink-strong"
      onClick={() => setOpenPath(open ? null : pathname)}>
      {initials || <UserRound aria-hidden="true" className="size-5" />}
      {unread > 0 && <span aria-hidden="true" className="absolute -end-1 -top-1 rounded-full bg-brand px-1.5 text-xs text-on-brand">{unread}</span>}
    </button>
    {unread > 0 && <span id={`${id}-unread`} className="sr-only">{unread} unread notifications</span>}
    {open && <div id={id} role="group" aria-label="Account options"
      className="absolute end-0 z-50 mt-2 grid w-52 gap-2 rounded-ui-panel border glass-surface p-3 shadow-ui-raised">
      {name && <p className="wrap-anywhere px-1 text-sm font-semibold">{name}</p>}
      <Link className={buttonStyles({ variant: "ghost", size: "sm", className: "justify-start" })} href="/profile" onClick={() => setOpenPath(null)}>
        <UserRound aria-hidden="true" className="size-4" /> Career profile
      </Link>
      <Link className={buttonStyles({ variant: "ghost", size: "sm", className: "justify-start" })} href="/settings" onClick={() => setOpenPath(null)}>
        Account settings
      </Link>
      <Link className={buttonStyles({ variant: "ghost", size: "sm", className: "justify-start" })} href="/notifications" onClick={() => setOpenPath(null)}>
        Notifications{unread ? ` (${unread} unread)` : ""}
      </Link>
      {adminPath === pathname && <Link className={buttonStyles({ variant: "ghost", size: "sm", className: "justify-start" })} href="/admin" onClick={() => setOpenPath(null)}>
        Platform operations
      </Link>}
      <Link className={buttonStyles({ variant: "ghost", size: "sm", className: "justify-start" })} href="/dashboard?tour=replay" onClick={() => setOpenPath(null)}>
        Replay tour
      </Link>
      <div className="flex items-center justify-between gap-2 px-1 text-sm"><span aria-hidden="true">Theme</span><ThemeToggle /></div>
      <MotionToggle />
      <Button variant="ghost" size="sm" className="justify-start" loading={pending} onClick={() => void signOut()}>
        <LogOut aria-hidden="true" className="size-4" /> Sign out
      </Button>
    </div>}
  </div>;
}
