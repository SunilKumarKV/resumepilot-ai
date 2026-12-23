import assert from "node:assert/strict";
import test from "node:test";
import { assertAllowedJobUrl, isDeniedHost } from "../dist/jobs/url-policy.js";

test("denies brand domains and aliases without matching lookalikes", () => {
  for (const host of ["jobs.LINKEDIN.com.", "www.naukri.com", "lnkd.in", "uk.indeed.com", "indeed.co.in", "glassdoor.com.au", "ambitionbox.com"]) {
    assert.equal(isDeniedHost(`https://${host}`), true);
  }
  assert.equal(isDeniedHost("https://notlinkedin.com"), false);
});
test("requires HTTPS, ordinary ports and public DNS addresses", async () => {
  const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];
  for (const url of ["http://example.com", "https://user@example.com", "https://example.com:444", "https://127.1", "https://[::1]", "https://localhost", "https://x.localhost"]) {
    await assert.rejects(assertAllowedJobUrl(url, publicDns));
  }
  for (const [address, family] of [["169.254.169.254", 4], ["10.1.2.3", 4], ["::ffff:127.0.0.1", 6], ["fe80::1", 6], ["fc00::1", 6]]) {
    await assert.rejects(assertAllowedJobUrl("https://example.com", async () => [...await publicDns(), { address, family }]));
  }
  assert.equal((await assertAllowedJobUrl("https://notlinkedin.com", publicDns)).address.family, 4);
});

test("redirects revalidate destinations, pin the DNS answer, and stop after three hops", async () => {
  const { fetchJobPage } = await import("../dist/jobs/url-policy.js");
  const abort = new AbortController();
  const checked = [];
  const dns = async (host) => {
    checked.push(host);
    return [{ family: 4, address: host === "private.example" ? "127.0.0.1" : "93.184.216.34" }];
  };
  const visited = [];
  const read = async (url, address) => {
    visited.push(url.href);
    assert.equal(address.address, "93.184.216.34");
    return { status: 302, body: "", location: "/repeat" };
  };
  await assert.rejects(fetchJobPage("https://public.example/jobs", abort.signal, {}, undefined, read, dns), /redirect limit/);
  assert.equal(visited.length, 4);
  for (const target of ["https://jobs.linkedin.com/posting", "https://private.example/jobs"]) {
    let requests = 0;
    await assert.rejects(fetchJobPage("https://public.example/jobs", abort.signal, {}, undefined, async () => {
      requests++;
      return { status: 302, body: "", location: target };
    }, dns));
    assert.equal(requests, 1);
  }
  assert.equal(checked.includes("jobs.linkedin.com"), false);
});
