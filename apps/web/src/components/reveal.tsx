"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

type RevealProps = ComponentPropsWithoutRef<"section"> & { as?: "div" | "section" };

export function Reveal({ as: Element = "section", ...props }: RevealProps) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || element.getBoundingClientRect().top < window.innerHeight) return;

    if (CSS.supports("animation-timeline: view()") && CSS.supports("animation-range: entry 0% entry 90%")) {
      element.dataset.reveal = "scroll";
      return () => { delete element.dataset.reveal; };
    }

    if (typeof IntersectionObserver !== "function") return;
    element.dataset.reveal = "pending";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.dataset.reveal = "entered";
      observer.disconnect();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.reveal;
    };
  }, []);

  if (Element === "div") return <div {...props} ref={ref as React.Ref<HTMLDivElement>} />;
  return <section {...props} ref={ref} />;
}
