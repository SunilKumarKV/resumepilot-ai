"use client";

import { useEffect, useRef } from "react";
import { systemMotion } from "../../lib/motion";

export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const display = useRef<HTMLSpanElement>(null);
  const visual = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = display.current;
    const overlay = visual.current;
    const root = document.documentElement;
    const reducedMotion = window.matchMedia(systemMotion);
    if (!host || !overlay || !Number.isFinite(value) || value === 0 ||
        reducedMotion.matches || root.dataset.motion === "reduce") return;

    const token = getComputedStyle(host).getPropertyValue("--motion-slow").trim();
    const duration = parseFloat(token) * (token.endsWith("ms") ? 1 : 1000) || 320;
    const start = performance.now();

    const finish = () => {
      delete host.dataset.counting;
      overlay.textContent = "";
    };

    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      if (progress >= 1 || reducedMotion.matches || root.dataset.motion === "reduce") {
        finish();
        return;
      }

      overlay.textContent = `${Math.trunc(value * (1 - (1 - progress) ** 3))}${suffix}`;
      host.dataset.counting = "";
      frame = requestAnimationFrame(tick);
    };

    let frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      finish();
    };
  }, [value, suffix]);

  return <span className="relative inline-block tabular-nums" ref={display}>
    <span className="count-up-final">{value}{suffix}</span>
    <span className="count-up-visual pointer-events-none absolute inset-0 select-none text-center"
      aria-hidden="true" ref={visual} />
  </span>;
}
