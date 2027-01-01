import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

export function signedClientIp(header: string | string[] | undefined, secret?: string, now = Date.now()) {
  if (!secret || typeof header !== "string" || header.length > 128) return;
  const match = /^v1;(\d{13});([a-f\d:.]{1,45});([a-f\d]{64})$/i.exec(header);
  if (!match) return;
  const [, timestamp, address, signature] = match;
  const age = now - Number(timestamp);
  if (age < 0 || age >= 60_000 || !isIP(address)) return;

  const expected = createHmac("sha256", secret).update(`v1;${timestamp};${address}`).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return;
  const normalized = address.replace(/^::ffff:/i, "");
  if (isIP(normalized) === 4) return normalized;
  return URL.parse(`http://[${address}]/`)?.hostname.slice(1, -1);
}
