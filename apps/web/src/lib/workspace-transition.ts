"use client";

import { flushSync } from "react-dom";

let active: ViewTransition | undefined;

function motionAvailable() {
  return typeof document.startViewTransition === "function" &&
    document.documentElement.dataset.motion !== "reduce" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function canTransitionTo(href: string) {
  return motionAvailable() && new URL(href, location.href).pathname !== location.pathname &&
    Boolean(document.querySelector("[data-workspace-content]"));
}

let pendingReflow: (() => void) | undefined;

export function transitionList(update: () => void) {
  if (!canTransitionList()) {
    update();
    return;
  }

  pendingReflow?.();
  active?.skipTransition();
  const root = document.documentElement;

  function commit() {
    if (pendingReflow !== commit) return;
    pendingReflow = undefined;
    flushSync(update);
  }

  pendingReflow = commit;
  delete root.dataset.workspaceTransition;
  root.dataset.listTransition = "";
  const transition = document.startViewTransition(commit);
  active = transition;
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (active === transition) active = undefined;
    if (!pendingReflow && !active) delete root.dataset.listTransition;
  });
}

function transitionNavigation(navigate: () => void, ready: () => boolean, scope: "list" | "workspace") {
  pendingReflow?.();
  active?.skipTransition();
  const root = document.documentElement;
  const attribute = scope === "list" ? "listTransition" : "workspaceTransition";
  delete root.dataset.listTransition;
  delete root.dataset.workspaceTransition;
  root.dataset[attribute] = "";
  const transition = document.startViewTransition(() => new Promise<void>((resolve) => {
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
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["data-workspace-route", "data-live-search"] });
    navigate();
    if (ready()) finish();
  }));

  active = transition;
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (active === transition) {
      active = undefined;
      delete root.dataset[attribute];
    }
  });
}

export function navigateWithTransition(href: string, navigate: () => void) {
  if (!canTransitionTo(href)) {
    navigate();
    return;
  }

  const pathname = new URL(href, location.href).pathname;
  transitionNavigation(navigate, () => Boolean(document.querySelector(`[data-workspace-route="${CSS.escape(pathname)}"]`)), "workspace");
}

export function canTransitionList() {
  return motionAvailable() && CSS.supports("view-transition-name", "match-element");
}

export function navigateList(href: string, navigate: () => void) {
  const search = new URL(href, location.href).searchParams.toString();
  transitionNavigation(navigate, () => Boolean(document.querySelector(`[data-live-search="${CSS.escape(search)}"]`)), "list");
}
