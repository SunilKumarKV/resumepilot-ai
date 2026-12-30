"use client";

import Link from "next/link";
import { Brand } from "../components/brand";
import { Illustration } from "../components/illustrations/illustration";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { buttonStyles } from "../components/ui/styles";
import { useRouteMonitor } from "../lib/route-monitor";

export default function AppError({ reset }: { reset: () => void }) {
  useRouteMonitor();
  return <main id="main-content" className="mx-auto max-w-xl space-y-4 px-6 py-12">
    <Brand />
    <Card className="space-y-4">
      <Illustration kind="error" className="h-16 w-24" />
      <h1 className="text-3xl font-semibold">This page could not be loaded</h1>
      <p className="text-ink-muted">Try loading the page again, or return home.</p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={reset}>Try again</Button>
        <Link href="/" className={buttonStyles({ variant: "secondary" })}>Return home</Link>
      </div>
    </Card>
  </main>;
}
