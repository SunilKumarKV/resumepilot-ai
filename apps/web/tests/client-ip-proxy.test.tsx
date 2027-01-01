// @vitest-environment node
import { createHmac } from "node:crypto";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequestHeaders, assertProxySigningConfig } from "../client-ip-proxy";
import { config, proxy } from "../src/proxy";

const secret = "synthetic-internal-proxy-secret-00000";
const now = 1_800_000_000_000;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("API request signing", () => {
  it("overwrites an inbound signature using only Vercel's single client address", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("INTERNAL_PROXY_SECRET", secret);
    const incoming = new Headers({
      "x-real-ip": "203.0.113.4",
      "x-forwarded-for": "198.51.100.1",
      "x-vercel-forwarded-for": "198.51.100.2",
      "x-client-ip-signed": "pretend-signature",
      origin: "https://app.example.test",
      cookie: "session=synthetic",
    });
    const payload = `v1;${now};203.0.113.4`;
    const result = apiRequestHeaders(incoming, now);
    expect(result.get("x-client-ip-signed")).toBe(`${payload};${createHmac("sha256", secret).update(payload).digest("hex")}`);
    expect(result.get("cookie")).toBe(incoming.get("cookie"));
    expect(result.get("origin")).toBe(incoming.get("origin"));
    const response = proxy(new NextRequest("https://app.example.test/api/auth/login", { headers: incoming }));
    expect(response.headers.get("x-middleware-request-x-client-ip-signed")).toContain(";203.0.113.4;");
    expect(response.headers.has("x-client-ip-signed")).toBe(false);
  });

  it("does not sign generic, ambiguous, or self-hosted forwarded addresses", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("INTERNAL_PROXY_SECRET", secret);
    const headers = new Headers({ "x-client-ip-signed": "forged", "x-forwarded-for": "198.51.100.1" });
    expect(apiRequestHeaders(headers).has("x-client-ip-signed")).toBe(false);
    headers.set("x-real-ip", "203.0.113.4, 198.51.100.1");
    expect(apiRequestHeaders(headers).has("x-client-ip-signed")).toBe(false);
    headers.set("x-real-ip", "203.0.113.4");
    vi.stubEnv("VERCEL", "");
    expect(apiRequestHeaders(headers).has("x-client-ip-signed")).toBe(false);
  });

  it("requires a strong key on Vercel and warns when using the temporary alias", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("INTERNAL_PROXY_SECRET", "");
    vi.stubEnv("SESSION_SECRET", "");
    expect(assertProxySigningConfig).toThrow("INTERNAL_PROXY_SECRET");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("SESSION_SECRET", secret);
    expect(assertProxySigningConfig).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("SESSION_SECRET is deprecated"));
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining(secret));
  });

  it("keeps large and unknown-size uploads on the external rewrite", () => {
    const match = (headers: Record<string, string>) => unstable_doesMiddlewareMatch({
      config, url: "/api/v1/resumes", headers, nextConfig: {},
    });
    const upload = { "content-type": "multipart/form-data; boundary=synthetic" };
    expect(match({})).toBe(true);
    expect(match({ "content-type": "application/json; charset=utf-8" })).toBe(true);
    expect(match({ ...upload, "content-length": "3999999" })).toBe(true);
    expect(match({ ...upload, "content-length": "4000000" })).toBe(false);
    expect(match({ ...upload, "content-length": "5243100" })).toBe(false);
    expect(match(upload)).toBe(false);
    expect(match({ "transfer-encoding": "chunked" })).toBe(false);
  });
});
