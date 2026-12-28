"use client";

import Image, { getImageProps } from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { systemMotion } from "../lib/motion";
import { buttonStyles } from "../components/ui/styles";

const image = {
  alt: "ResumePilot match report showing a score, coverage by requirement, and skill gaps for a sample resume.",
  width: 1060,
  height: 564,
  sizes: "(min-width: 1320px) 620px, (min-width: 1024px) 48vw, 94vw",
};

const colorScheme = "(prefers-color-scheme: dark)";
const screenshots = { light: "/comparison-preview-light.webp", dark: "/comparison-preview-dark.webp" };
const { props: dark } = getImageProps({ ...image, src: screenshots.dark });

function subscribe(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-motion"] });
  const media = [matchMedia(colorScheme), matchMedia(systemMotion)];
  media.forEach((query) => query.addEventListener("change", callback));
  return () => {
    observer.disconnect();
    media.forEach((query) => query.removeEventListener("change", callback));
  };
}

function previewPreferences() {
  const theme = document.documentElement.dataset.theme || (matchMedia(colorScheme).matches ? "dark" : "light");
  const reduce = document.documentElement.dataset.motion === "reduce" || matchMedia(systemMotion).matches;
  return `${theme}:${reduce ? "reduce" : "full"}`;
}

export function LandingPreview() {
  const preference = useSyncExternalStore(subscribe, previewPreferences, () => ":reduce");
  const [theme, motion] = preference.split(":");
  const allowDemo = motion === "full";
  const displayedTheme = theme === "dark" ? "dark" : "light";
  const media = theme === "dark" ? "all" : theme === "light" ? "not all" : colorScheme;
  const preview = useRef<HTMLDivElement>(null);
  const [intersected, setIntersected] = useState(false);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const frame = preview.current;
    if (!frame || !allowDemo || typeof IntersectionObserver !== "function") return;
    let idle: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      const onScreen = entry.intersectionRatio >= 0.2;
      setVisible(onScreen);
      if (idle !== undefined) cancelIdleCallback(idle);
      if (!onScreen) return;
      if (typeof requestIdleCallback === "function") {
        idle = requestIdleCallback(() => setIntersected(true));
      } else {
        setIntersected(true);
      }
    }, { threshold: 0.2 });
    observer.observe(frame);
    return () => {
      observer.disconnect();
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, [allowDemo]);

  const source = screenshots[displayedTheme];
  const ready = allowDemo && intersected && loaded.has(source);
  return <figure className="min-w-0 rounded-3xl border border-border bg-surface-muted p-3 shadow-ui-raised sm:p-5">
    <div ref={preview} className="relative aspect-[265/141] overflow-hidden rounded-xl border border-border-strong bg-surface">
      <picture className="block h-full">
        <source media={media} srcSet={dark.srcSet} sizes={dark.sizes} />
        <Image {...image} alt={image.alt} src={screenshots.light} loading="eager" fetchPriority="high" className="h-full w-full" />
      </picture>
      {allowDemo && intersected && <div className="landing-demo-layer absolute inset-0 pointer-events-none"
        aria-hidden="true" data-demo-ready={ready || undefined} data-demo-running={visible && !paused}>
        <Image {...image} key={source} alt="" src={source} loading="lazy" className="h-full w-full"
          onLoad={() => setLoaded((current) => new Set(current).add(source))} />
      </div>}
    </div>
    <figcaption className="mt-2 grid min-h-11 md:min-h-10 grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-2 text-sm leading-5 font-medium text-ink-muted">
      <span>Example match report · Sample data</span>
      {ready && <button type="button" className={buttonStyles({ className: "landing-demo-control", size: "sm", variant: "ghost" })}
        aria-label={paused ? "Play preview" : "Pause preview"}
        onClick={() => setPaused((current) => !current)}>{paused ? "Play" : "Pause"}</button>}
    </figcaption>
  </figure>;
}
