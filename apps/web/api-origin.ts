export function apiOrigin(): string {
  const url = new URL(process.env.API_INTERNAL_ORIGIN ?? "http://127.0.0.1:4000");
  if (!/^https?:$/.test(url.protocol) || url.href !== `${url.origin}/`) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP origin.");
  }
  return url.origin;
}
