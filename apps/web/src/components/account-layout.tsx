import Link from "next/link";
import type { ReactNode } from "react";

export function AccountLayout({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <main className={`mx-auto min-h-dvh px-6 py-12 sm:py-20 ${wide ? "max-w-5xl" : "max-w-2xl"}`}>
      <Link href="/" className="font-semibold text-teal-800 hover:underline">ResumePilot AI</Link>
      <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-10">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">{title}</h1>
        {children}
      </section>
    </main>
  );
}
