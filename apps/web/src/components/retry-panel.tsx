"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { linkClass } from "./form-feedback";

export function RetryPanel({ message }: { message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-muted p-4">
      <p role="alert">{message}</p>
      <button type="button" className={linkClass} disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        {pending ? "Retrying…" : "Try again"}
      </button>
    </div>
  );
}
