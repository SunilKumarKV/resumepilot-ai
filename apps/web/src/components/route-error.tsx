"use client";

import { useRouteMonitor } from "../lib/route-monitor";
import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { AccountLayout } from "./account-layout";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

export function RouteError({ title, retry }: { title: string; retry: () => void }) {
  useRouteMonitor();
  const router = useRouter();
  return <AccountLayout title={title} wide>
    <Card className="space-y-3">
      <p role="alert">This page could not be loaded.</p>
      <Button onClick={() => startTransition(() => { router.refresh(); retry(); })}>Try again</Button>
    </Card>
  </AccountLayout>;
}
