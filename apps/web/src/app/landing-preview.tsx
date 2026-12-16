"use client";

import Image, { getImageProps } from "next/image";
import { useSyncExternalStore } from "react";

const image = {
  alt: "ResumePilot match report showing a score, coverage by requirement, and skill gaps for a sample resume.",
  width: 1060,
  height: 564,
  sizes: "(min-width: 1320px) 620px, (min-width: 1024px) 48vw, 94vw",
};

function subscribe(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const { props: dark } = getImageProps({ ...image, src: "/comparison-preview-dark.webp" });

export function LandingPreview() {
  const theme = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? "", () => "");
  const media = theme === "dark" ? "all" : theme === "light" ? "not all" : "(prefers-color-scheme: dark)";
  return <figure className="min-w-0 rounded-3xl border border-border bg-surface-muted p-3 sm:p-5">
    <div className="overflow-hidden rounded-xl border border-border-strong bg-surface">
      <picture>
        <source media={media} srcSet={dark.srcSet} sizes={dark.sizes} />
        <Image {...image} alt={image.alt} src="/comparison-preview-light.webp" loading="eager" fetchPriority="high" className="aspect-[265/141] h-auto w-full" />
      </picture>
    </div>
    <figcaption className="mt-3 text-center text-sm font-medium text-ink-muted">Example match report · Sample data</figcaption>
  </figure>;
}
