import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "./theme-toggle";
import { buttonStyles } from "./ui/styles";
import { Brand } from "./brand";
import { WorkspaceNav } from "./workspace-nav";

export function AccountLayout({ title, children, wide = false, publicPage = false }: {
  title: string; children: ReactNode; wide?: boolean; publicPage?: boolean;
}) {
  if (publicPage) return (
    <div className="mx-auto min-h-dvh max-w-2xl px-5 py-10 sm:px-10 sm:py-16">
      <header className="flex flex-wrap items-center justify-between gap-3"><Brand /><ThemeToggle /></header>
      <main id="main-content" className="mt-8 rounded-[1.5rem] border border-border bg-surface p-6 shadow-sm sm:p-10">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );

  return (
    <div className="min-h-dvh">
      <a href="#main-content" className="fixed top-3 left-3 z-10 -translate-y-20 rounded-lg bg-surface px-4 py-2 font-semibold focus:translate-y-0">Skip to content</a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[86rem] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Brand />
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/profile" className={buttonStyles({ variant: "ghost" })}>Career profile</Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[86rem] gap-5 px-4 py-5 sm:px-8 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-7 md:py-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="border-b border-border pb-3 md:border-b-0">
          <WorkspaceNav />
          <nav aria-label="Practice" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs font-semibold text-ink-muted md:flex-col md:items-start md:px-3 md:text-sm">
            <Link className="py-1 hover:underline" href="/interview-practice">Interview Practice</Link>
          </nav>
        </div>
        <main id="main-content" className="min-w-0" tabIndex={-1}>
          <section className={`rounded-[1.4rem] border border-border bg-surface p-5 shadow-sm sm:p-7 ${wide ? "" : "max-w-4xl"}`}>
            <h1 className="mb-6 text-3xl font-semibold tracking-[-0.045em] sm:text-[2.5rem]">{title}</h1>
            {children}
          </section>
        </main>
      </div>
    </div>
  );
}
