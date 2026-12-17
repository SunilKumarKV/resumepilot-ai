"use client";

import { useEffect } from "react";

export function useRouteMonitor() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ERROR_MONITORING !== "true") return;
    // The browser never sends the thrown error, URL, or any candidate data.
    void fetch("/api/error-monitor", { method: "POST", credentials: "omit", keepalive: true }).catch(() => undefined);
  }, []);
}
