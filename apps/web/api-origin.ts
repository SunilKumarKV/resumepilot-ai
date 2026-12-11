export function apiOrigin(): string {
  const configured = process.env.API_INTERNAL_ORIGIN;
  if (process.env.VERCEL === "1" && (!configured || !configured.startsWith("https://"))) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTPS origin on Vercel.");
  }
  const url = new URL(configured ?? "http://127.0.0.1:4000");
  if (!/^https?:$/.test(url.protocol) || url.href !== `${url.origin}/`) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP origin.");
  }
  return url.origin;
}
