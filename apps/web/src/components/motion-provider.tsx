"use client";

import { useEffect, useSyncExternalStore } from "react";
import { motionKey, systemMotion } from "../lib/motion";

const preferenceChanged = "resumepilot-motion-change";
let temporaryPreference: boolean | undefined;

export function MotionProvider() {
  useEffect(() => {
    const media = matchMedia(systemMotion);
    const sync = () => applyMotion(media.matches);
    sync();
    const unsubscribe = subscribe(sync);
    media.addEventListener("change", sync);
    return () => {
      unsubscribe();
      media.removeEventListener("change", sync);
    };
  }, []);
  return null;
}

function readPreference() {
  if (temporaryPreference !== undefined) return temporaryPreference;
  try {
    return localStorage.getItem(motionKey) === "true";
  } catch {
    return false;
  }
}

function applyMotion(system: boolean) {
  document.documentElement.dataset.motion = readPreference() || system ? "reduce" : "full";
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === motionKey || event.key === null) onChange();
  };
  addEventListener(preferenceChanged, onChange);
  addEventListener("storage", onStorage);
  return () => {
    removeEventListener(preferenceChanged, onChange);
    removeEventListener("storage", onStorage);
  };
}

function setReduce(value: boolean) {
  try {
    localStorage.setItem(motionKey, String(value));
    temporaryPreference = undefined;
  } catch {
    temporaryPreference = value;
  }
  applyMotion(matchMedia(systemMotion).matches);
  dispatchEvent(new Event(preferenceChanged));
}

export function MotionToggle() {
  const reduce = useSyncExternalStore(subscribe, readPreference, () => false);
  return <label className="flex min-h-9 items-center justify-between gap-2 px-1 text-sm">
    <span>Reduce animations</span>
    <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={reduce}
      onChange={(event) => setReduce(event.target.checked)} />
  </label>;
}
