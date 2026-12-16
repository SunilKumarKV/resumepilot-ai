export const sessionExpiredEvent = "resumepilot:session-expired";

export function expireSession() {
  window.dispatchEvent(new Event(sessionExpiredEvent));
}

export function returnPath(value?: string | null) {
  if (typeof value !== "string" || !value.startsWith("/") || value.includes("\\") ||
      [...value].some((character) => character.charCodeAt(0) < 32)) return undefined;
  const base = "https://resumepilot.invalid";
  if (!URL.canParse(value, base)) return undefined;
  const url = new URL(value, base);
  return url.origin === base && !url.pathname.startsWith("//") && !["/login", "/register", "/start"].includes(url.pathname)
    ? url.pathname + url.search + url.hash
    : undefined;
}

export function expiredLogin(path?: string | null) {
  const query = new URLSearchParams({ expired: "1" });
  const destination = returnPath(path);
  if (destination) query.set("returnTo", destination);
  return `/login?${query}`;
}
