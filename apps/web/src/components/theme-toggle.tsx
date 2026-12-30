"use client";

import { useSyncExternalStore } from "react";
import { Monitor } from "lucide-react";
import { systemTheme, themeKey, type ThemePreference } from "../lib/theme";
import { Select } from "./ui/select";

const eventName = "resumepilot-theme-change";
let temporaryPreference: ThemePreference | undefined;

function getPreference(): ThemePreference {
  if (temporaryPreference) return temporaryPreference;
  try {
    const value = localStorage.getItem(themeKey);
    if (value === "light" || value === "dark") return value;
  } catch {}
  return "system";
}

function applyTheme() {
  const preference = getPreference();
  document.documentElement.dataset.theme = preference === "system"
    ? matchMedia(systemTheme).matches ? "dark" : "light"
    : preference;
}

function subscribe(onChange: () => void) {
  const media = matchMedia(systemTheme);
  function sync() {
    applyTheme();
    onChange();
  }
  addEventListener(eventName, sync);
  addEventListener("storage", sync);
  media.addEventListener("change", sync);
  sync();
  return () => {
    removeEventListener(eventName, sync);
    removeEventListener("storage", sync);
    media.removeEventListener("change", sync);
  };
}

function setPreference(value: ThemePreference) {
  try {
    localStorage.setItem(themeKey, value);
    temporaryPreference = undefined;
  } catch {
    temporaryPreference = value;
  }
  applyTheme();
  dispatchEvent(new Event(eventName));
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getPreference, (): ThemePreference => "system");

  return <label className="inline-flex min-w-0 items-center gap-1.5">
    <Monitor aria-hidden="true" className="hidden size-4 shrink-0 text-ink-muted sm:block" />
    <span className="sr-only">Color theme</span>
    <Select className="mt-0 min-h-11 lg:min-h-10 w-auto px-2 text-sm font-semibold" value={theme}
      onChange={(event) => setPreference(event.target.value as ThemePreference)}>
      <option value="light">Light</option>
      <option value="system">System</option>
      <option value="dark">Dark</option>
    </Select>
  </label>;
}
