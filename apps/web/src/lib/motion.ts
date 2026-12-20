export const motionKey = "resumepilot-reduce-motion";
export const systemMotion = "(prefers-reduced-motion: reduce)";

export const motionInit = `(() => {
  let reduce = false;
  try { reduce = localStorage.getItem(${JSON.stringify(motionKey)}) === "true"; } catch {}
  document.documentElement.dataset.motion = reduce || matchMedia(${JSON.stringify(systemMotion)}).matches ? "reduce" : "full";
})();`;
