"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "./ui/button";

export function RetryPanel({ message }: { message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-ui-control rounded-ui-panel border border-border bg-surface-muted p-ui-panel">
      <p role="alert">{message}</p>
      <Button type="button" variant="secondary" size="sm" loading={pending} onClick={() => startTransition(() => router.refresh())}>
        {pending ? "Retrying…" : "Try again"}
      </Button>
    </div>
  );
}
