"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { canTransitionList, navigateList } from "../../lib/workspace-transition";

export function LiveSearchForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  return <form action="/placement#live-jobs" onSubmit={(event) => {
    if (!canTransitionList()) return;
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") params.append(name, value);
    }
    const href = `/placement?${params}#live-jobs`;
    navigateList(href, () => router.push(href));
  }}>{children}</form>;
}
