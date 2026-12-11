import Link from "next/link";
import { AccountLayout } from "../../../components/account-layout";
import { linkClass } from "../../../components/form-feedback";
import { comparisonOptions } from "../comparison-options";
import { VersionForm } from "./version-form";

export default async function VersionsPage() {
  const options = await comparisonOptions();
  return (
    <AccountLayout title="Compare Versions" wide>
      <Link className={linkClass} href="/compare">Back to Compare</Link>
      {options ? <VersionForm {...options} /> : <p className="mt-4" role="alert">The comparison options could not be loaded. Refresh to retry.</p>}
    </AccountLayout>
  );
}
