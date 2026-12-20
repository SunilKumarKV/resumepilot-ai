import Link from "next/link";
import { AccountLayout } from "./account-layout";
import { LoadingSnapshot } from "./loading-crossfade";
import { layouts, LoadingShape, type LoadingTitle } from "./loading-shapes";

export { Skeleton } from "./loading-shapes";

export function RouteLoadingBody({ title }: { title: LoadingTitle }) {
  return <>
    <p role="status" className="sr-only">Loading {title}…</p>
    <LoadingSnapshot title={title}><LoadingShape title={title} /></LoadingSnapshot>
  </>;
}

export function RouteLoading({ title }: { title: LoadingTitle }) {
  const layout = layouts[title];
  if ("public" in layout) return <main className={`mx-auto max-w-3xl ${layout.spacing} p-4 sm:p-6`}>
    {title === "Resume data and privacy" && <Link href="/" className="font-semibold text-link underline">ResumePilot AI</Link>}
    <h1 className="text-2xl font-semibold">{title}</h1>
    <RouteLoadingBody title={title} />
  </main>;

  return <AccountLayout title={title} wide={layout.wide} loading description={"description" in layout ? layout.description : undefined}>
    <RouteLoadingBody title={title} />
  </AccountLayout>;
}
