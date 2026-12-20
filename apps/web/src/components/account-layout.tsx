import type { ReactNode } from "react";
import { ThemeToggle } from "./theme-toggle";
import { SkipLink } from "./skip-link";
import { Brand } from "./brand";
import { WorkspaceNav } from "./workspace-nav";
import { CommandPalette } from "./command-palette";
import { AccountMenu } from "./account-menu";
import { PageHeader } from "./page-header";
import { LoadingCrossfade } from "./loading-crossfade";
import { layouts } from "./loading-shapes";

export function AccountLayout({ title, children, wide = false, publicPage = false, description, action, loading = false }: {
  title: string; children: ReactNode; wide?: boolean; publicPage?: boolean; description?: string; action?: ReactNode; loading?: boolean;
}) {
  if (publicPage) return (
    <div className="mx-auto min-h-dvh max-w-2xl px-5 py-10 sm:px-10 sm:py-16">
      <SkipLink />
      <header className="flex flex-wrap items-center justify-between gap-3"><Brand /><ThemeToggle /></header>
      <main id="main-content" tabIndex={-1} className="page-enter mt-8 rounded-[1.5rem] border border-border bg-surface p-6 shadow-sm sm:p-10">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );

  return (
    <div className="min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
      <SkipLink />
      <header className="workspace-safe-header relative z-40 border-b glass-surface">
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
        <main id="main-content" data-workspace-content className="min-w-0" tabIndex={-1}>
          <section className={`rounded-[1.4rem] border border-border bg-surface px-4 pb-5 pt-1 shadow-sm sm:px-7 sm:pb-7 ${wide ? "" : "max-w-4xl"}`}>
            <PageHeader title={title} description={description} action={action} />
            <div className="[&_[id]]:scroll-mt-32">
              {!loading && Object.hasOwn(layouts, title) ? <LoadingCrossfade key={title} title={title}>{children}</LoadingCrossfade> : children}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
