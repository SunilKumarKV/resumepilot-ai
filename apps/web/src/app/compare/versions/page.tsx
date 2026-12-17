import type { Metadata } from "next";
import Link from "next/link";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { comparisonOptions } from "../comparison-options";
import { VersionForm } from "./version-form";

export const metadata: Metadata = { title: "Compare versions" };

export default async function VersionsPage({ searchParams }: { searchParams: Promise<{ before?: string; after?: string }> }) {
  const [options, selection] = await Promise.all([comparisonOptions(), searchParams]);
  return (
    <AccountLayout title="Compare Versions" wide>
      <Link className={linkClass} href="/compare">Back to Compare</Link>
      {options ? <VersionForm {...options} initial={selection} /> : <p className="mt-4" role="alert">The comparison options could not be loaded. Refresh to retry.</p>}
    </AccountLayout>
  );
}
