import type { KeyboardEvent } from "react";

export function cycleTabFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]",
  )).filter((control) => control.tabIndex >= 0 && !control.matches(":disabled") &&
    !control.closest("[inert]") && control.getClientRects().length && getComputedStyle(control).visibility === "visible");
  const first = controls[0];
  const last = controls.at(-1);
  const edge = event.shiftKey ? first : last;
  if (event.target === edge) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
