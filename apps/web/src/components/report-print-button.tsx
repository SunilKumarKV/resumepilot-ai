"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "./ui/button";

export function ReportPrintButton() {
  useEffect(() => {
    const opened = new Set<HTMLDetailsElement>();
    function prepare() {
      for (const item of document.querySelectorAll<HTMLDetailsElement>("[data-print-report] details:not([open])")) {
        opened.add(item);
        item.open = true;
      }
    }
    function restore() {
      for (const item of opened) item.open = false;
      opened.clear();
    }
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", prepare);
      window.removeEventListener("afterprint", restore);
      restore();
    };
  }, []);

  return <Button data-print-hide variant="secondary" onClick={() => window.print()}>
    <Printer aria-hidden="true" className="size-4" /> Print or save as PDF
  </Button>;
}
