"use client";

import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { expiredLogin, sessionExpiredEvent } from "../lib/session-feedback";
import { buttonStyles } from "./ui/styles";

const Toaster = dynamic(() => import("sonner").then((module) => module.Toaster), { ssr: false });

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function FeedbackProvider() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const [signIn, setSignIn] = useState("");
  useEffect(() => {
    function expire() {
      setSignIn(expiredLogin(location.pathname + location.search + location.hash));
    }
    window.addEventListener(sessionExpiredEvent, expire);
    return () => window.removeEventListener(sessionExpiredEvent, expire);
  }, []);

  return <>
    {!online && <p role="status" className="sticky top-0 z-30 border-b border-border bg-surface-muted px-4 py-2 text-center font-medium text-warning">
      You’re offline. Reconnect to continue.
    </p>}
    {signIn && <div className="sticky top-0 z-30 flex flex-wrap items-center justify-center gap-3 border-b border-border bg-surface-muted px-4 py-2">
      <p role="alert">Session expired, sign in again.</p>
      <Link href={signIn} className={buttonStyles({ size: "sm" })} onClick={() => setSignIn("")}>Sign in again</Link>
    </div>}
    <Toaster position="bottom-right" closeButton
      icons={{ success: <CircleCheck aria-hidden="true" className="ui-success-tick size-4 shrink-0 text-link" /> }}
      toastOptions={{
        classNames: {
          toast: "!rounded-ui-control !bg-surface !text-ink !border-border-strong !shadow-ui-raised",
          description: "!text-ink-muted",
          success: "!border-link",
          error: "!border-danger",
          closeButton: "!bg-surface !text-ink !border-border-strong",
        },
      }} />
  </>;
}
