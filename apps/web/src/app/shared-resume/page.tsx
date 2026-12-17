import type { Metadata } from "next";
import { Recipient } from "./recipient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared resume", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default function SharedResumePage() {
  return <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">Shared resume</h1>
    <Recipient />
  </main>;
}
