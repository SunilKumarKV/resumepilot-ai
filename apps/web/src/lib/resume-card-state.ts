const storageKey = "resumepilot:resume-card-state";
const changeEvent = "resumepilot:resume-card-state";
export type ResumeCardState = Record<string, { lastUsed?: string; score?: number | null }>;
let memory = "{}";

export function resumeCardSnapshot() {
  try {
    return localStorage.getItem(storageKey) ?? memory;
  } catch {
    return memory;
  }
}

export function parseResumeCardState(snapshot: string): ResumeCardState {
  try {
    const entries: unknown = JSON.parse(snapshot);
    return typeof entries === "object" && entries !== null && !Array.isArray(entries) ? entries as ResumeCardState : {};
  } catch {
    return {};
  }
}

export function subscribeResumeCards(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(changeEvent, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(changeEvent, update);
  };
}

export function rememberResume(id: string, detail: ResumeCardState[string] = {}) {
  const state = parseResumeCardState(resumeCardSnapshot());
  const entry = { ...state[id], ...detail, lastUsed: new Date().toISOString() };
  delete state[id];
  memory = JSON.stringify(Object.fromEntries([...Object.entries(state), [id, entry]].slice(-200)));
  try { localStorage.setItem(storageKey, memory); } catch {}
  window.dispatchEvent(new Event(changeEvent));
}
