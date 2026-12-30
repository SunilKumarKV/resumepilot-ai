import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "./brand";
import { linkClass } from "./form-feedback";

export function publicOperator(env = process.env) {
  const email = env.PUBLIC_CONTACT_EMAIL?.trim();
  return {
    name: env.PUBLIC_OPERATOR_NAME?.trim(),
    address: env.PUBLIC_OPERATOR_ADDRESS?.trim(),
    email: email && /^[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]+$/.test(email) ? email : undefined,
  };
}

export function PublicFooter() {
  return <footer className="mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-10">
    <Brand />
    <nav aria-label="Site information" className="flex flex-wrap gap-4 text-sm">
      <Link className={`${linkClass} inline-flex min-h-11 min-w-11 items-center justify-center lg:min-h-0`} href="/privacy">Privacy</Link>
      <Link className={`${linkClass} inline-flex min-h-11 min-w-11 items-center justify-center lg:min-h-0`} href="/terms">Terms</Link>
      <Link className={`${linkClass} inline-flex min-h-11 min-w-11 items-center justify-center lg:min-h-0`} href="/contact">Contact</Link>
    </nav>
  </footer>;
}

export function PublicInformation({ title, children }: { title: string; children: ReactNode }) {
  return <>
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-10">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {children}
    </main>
    <PublicFooter />
  </>;
}
