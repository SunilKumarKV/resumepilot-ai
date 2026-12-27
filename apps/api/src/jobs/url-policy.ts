import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const maxJobPageBytes = 1_048_576;
const denied = ["linkedin.com", "linkedin.cn", "lnkd.in", "naukri.com", "naukrigulf.com", "indeed.com", "indeed.jobs", "glassdoor.com", "ambitionbox.com"];
const countryBrands = /(?:^|\.)(?:indeed|glassdoor)\.(?:[a-z]{2,3}|(?:co|com|org|net)\.[a-z]{2})$/;
const restricted = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) restricted.addSubnet(address, prefix);
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) {
  restricted.addSubnet(address, prefix, "ipv6");
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

function hostname(url: URL) {
  return url.hostname.toLowerCase().replace(/\.+$/, "");
}

export function isDeniedHost(input: string | URL) {
  const host = hostname(new URL(input));
  return denied.some((domain) => host === domain || host.endsWith(`.${domain}`)) || countryBrands.test(host);
}

export function validateJobUrl(input: string | URL) {
  const url = new URL(input);
  const host = hostname(url);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      host.length > 253 || !host.includes(".") || host.endsWith(".localhost") || isIP(host.replace(/^\[|\]$/g, "")) || isDeniedHost(url)) {
    throw new Error("Job URL is not allowed.");
  }
  url.hostname = host;
  url.hash = "";
  return url;
}

export async function assertAllowedJobUrl(input: string | URL, resolve = lookup) {
  const url = validateJobUrl(input);
  const addresses = await resolve(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address, family }) =>
    family === 4 ? isIP(address) !== 4 || restricted.check(address) :
      family !== 6 || isIP(address) !== 6 || !globalV6.check(address, "ipv6") || restricted.check(address, "ipv6"))) {
    throw new Error("Job URL resolves to a restricted address.");
  }
  return { url, address: addresses[0] };
}

export async function fetchJobPage(input: string | URL, signal: AbortSignal, headers: Record<string, string> = {},
  allowHop: (url: URL) => boolean = () => true, read = readJobResponse, resolve = lookup) {
  let next = input;
  for (let count = 0; count <= 3; count++) {
    signal.throwIfAborted();
    const target = validateJobUrl(next);
    if (!allowHop(target)) throw new Error("Job URL is outside the allowed host.");
    const { url, address } = await assertAllowedJobUrl(target, resolve);
    signal.throwIfAborted();
    const result = await read(url, address, signal, headers);
    if (Buffer.byteLength(result.body) > maxJobPageBytes) throw new Error("Job page exceeds the size limit.");
    if (!result.location) return { ...result, url };
    next = new URL(result.location, url);
  }
  throw new Error("Job URL exceeded the redirect limit.");
}

function readJobResponse(url: URL, address: { address: string; family: number }, signal: AbortSignal, headers: Record<string, string>) {
  return new Promise<{ status: number; location?: string; body: string }>((resolve, reject) => {
    const req = request(url, { signal, headers, agent: false, family: address.family,
      // Pin the validated address while preserving the original TLS hostname.
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        resolve({ status, location: res.headers.location, body: "" });
        res.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > maxJobPageBytes) {
          reject(new Error("Job page exceeds the size limit."));
          res.destroy();
        } else chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}
