const changed = "resumepilot:onboarding";
const memory = new Set<string>();

function key(accountId: string, step: "dismissed" | "comparison") {
  return `resumepilot:onboarding:${accountId}:${step}`;
}

function read(name: string) {
  try { return memory.has(name) || localStorage.getItem(name) === "1"; }
  catch { return memory.has(name); }
}

function write(name: string) {
  memory.add(name);
  try { localStorage.setItem(name, "1"); } catch {}
  window.dispatchEvent(new Event(changed));
}

export function subscribeOnboarding(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changed, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(changed, callback);
  };
}

export function onboardingSnapshot(accountId: string) {
  return Number(read(key(accountId, "comparison"))) + 2 * Number(read(key(accountId, "dismissed")));
}

export function dismissOnboarding(accountId: string) {
  write(key(accountId, "dismissed"));
}

export async function rememberComparison() {
  try {
    const response = await fetch("/api/auth/me", { cache: "no-store", keepalive: true });
    if (!response.ok) return;
    const { id } = await response.json();
    if (typeof id === "string") write(key(id, "comparison"));
  } catch {}
}
