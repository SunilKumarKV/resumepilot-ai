import { BrandMark } from "./brand-mark";

export const splashInit = `(() => {
  const root = document.documentElement;
  if (document.readyState === "complete") return;
  root.dataset.initialLoad = "";
  window.addEventListener("load", () => { delete root.dataset.initialLoad; }, { once: true });
})();`;

export function InitialLoadSplash() {
  return <div aria-hidden="true" data-initial-splash
    className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-ui-control border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink shadow-ui-raised">
    <BrandMark size={18} />
    Loading ResumePilot AI…
  </div>;
}
