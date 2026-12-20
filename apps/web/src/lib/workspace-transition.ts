"use client";

let active: ViewTransition | undefined;

export function canTransitionTo(href: string) {
  return typeof document.startViewTransition === "function" &&
    document.documentElement.dataset.motion !== "reduce" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    new URL(href, location.href).pathname !== location.pathname &&
    Boolean(document.querySelector("[data-workspace-content]"));
}

export function navigateWithTransition(href: string, navigate: () => void) {
  if (!canTransitionTo(href)) {
    navigate();
    return;
  }

  active?.skipTransition();
  const pathname = new URL(href, location.href).pathname;
  const root = document.documentElement;
  root.dataset.workspaceTransition = "";
  const transition = document.startViewTransition(() => new Promise<void>((resolve) => {
    const ready = () => Boolean(document.querySelector(`[data-workspace-route="${CSS.escape(pathname)}"]`));
    const finish = () => {
      observer.disconnect();
      clearTimeout(timeout);
      resolve();
    };
    const observer = new MutationObserver(() => {
      if (ready()) finish();
    });
    // Let slow or redirected navigations continue without a frozen snapshot.
    const timeout = window.setTimeout(() => {
      transition.skipTransition();
      finish();
    }, 250);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-workspace-route"] });
    navigate();
    if (ready()) finish();
  }));

  active = transition;
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (active === transition) {
      active = undefined;
      delete root.dataset.workspaceTransition;
    }
  });
}
