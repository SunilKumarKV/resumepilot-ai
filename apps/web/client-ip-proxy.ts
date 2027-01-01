import { createHmac } from "node:crypto";
import { isIP } from "node:net";

function legacySecret() {
  return process.env.SESSION_SECRET?.trim();
}

function proxySecret() {
  return process.env.INTERNAL_PROXY_SECRET?.trim() || legacySecret();
}

export function assertProxySigningConfig() {
  if (process.env.VERCEL !== "1") return;
  if ((proxySecret()?.length ?? 0) < 32) {
    throw new Error("INTERNAL_PROXY_SECRET must contain at least 32 characters on Vercel.");
  }
  if (!process.env.INTERNAL_PROXY_SECRET?.trim() && legacySecret()) {
    console.warn("SESSION_SECRET is deprecated. Set INTERNAL_PROXY_SECRET before the next release.");
  }
}

export function apiRequestHeaders(incoming: Headers, now = Date.now()) {
  const headers = new Headers(incoming);
  headers.delete("x-client-ip-signed");

  // Only the Vercel ingress can attest this address. Never sign generic forwarded
  // headers or use Vercel's header on a standalone Next server.
  const address = incoming.get("x-real-ip");
  const secret = proxySecret();
  if (process.env.VERCEL === "1" && secret && secret.length >= 32 && address &&
      /^[a-f\d:.]{1,45}$/i.test(address) && isIP(address)) {
    const payload = `v1;${now};${address}`;
    headers.set("x-client-ip-signed", `${payload};${createHmac("sha256", secret).update(payload).digest("hex")}`);
  }
  return headers;
}
