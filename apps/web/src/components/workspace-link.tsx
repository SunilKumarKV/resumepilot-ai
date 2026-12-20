"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { canTransitionTo, navigateWithTransition } from "../lib/workspace-transition";

export function WorkspaceLink({ href, sharedKey, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string; sharedKey?: string }) {
  const router = useRouter();
  return <Link {...props} href={href} onNavigate={(event) => {
    if (!canTransitionTo(href)) return;
    event.preventDefault();
    navigateWithTransition(href, () => router.push(href), sharedKey);
  }} />;
}
