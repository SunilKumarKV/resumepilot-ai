import Link from "next/link";
import { Brand } from "../components/brand";
import { buttonClass } from "../components/form-feedback";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-6 py-12 sm:py-20">
      <Brand />
      <h1 className="mt-8 text-3xl font-semibold tracking-tight">Page unavailable</h1>
      <p className="mt-3">The page may have moved or your account may no longer have access.</p>
      <Link href="/" className={`${buttonClass} mt-5`}>Return home</Link>
    </main>
  );
}
