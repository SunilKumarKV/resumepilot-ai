import type { ReactNode } from "react";
import { ThemeToggle } from "./theme-toggle";
import { Brand } from "./brand";
import { WorkspaceNav } from "./workspace-nav";
import { CommandPalette } from "./command-palette";
import { AccountMenu } from "./account-menu";
import { PageHeader } from "./page-header";

export function AccountLayout({ title, children, wide = false, publicPage = false, description, action }: {
  title: string; children: ReactNode; wide?: boolean; publicPage?: boolean; description?: string; action?: ReactNode;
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
    <div className="min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
      <a href="#main-content" className="fixed top-3 left-3 z-50 -translate-y-24 rounded-lg bg-surface px-4 py-2 font-semibold focus:translate-y-0">Skip to content</a>
      <header className="relative z-40 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[86rem] flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-8">
          <Brand />
          <div className="flex shrink-0 items-center gap-2">
            <CommandPalette />
            <AccountMenu />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[86rem] items-start gap-5 px-3 py-4 sm:px-8 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-7 md:py-7 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <WorkspaceNav />
        <main id="main-content" className="min-w-0" tabIndex={-1}>
          <section className={`rounded-[1.4rem] border border-border bg-surface px-4 pb-5 pt-1 shadow-sm sm:px-7 sm:pb-7 ${wide ? "" : "max-w-4xl"}`}>
            <PageHeader title={title} description={description} action={action} />
            <div className="[&_[id]]:scroll-mt-32">{children}</div>
          </section>
        </main>
      </div>
    </div>
  );
}
