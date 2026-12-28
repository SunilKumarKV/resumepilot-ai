import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { proxy } from "../src/proxy";

describe("web security headers", () => {
  it("sets common headers and preserves private share rules", async () => {
    const rules = await nextConfig.headers?.();
    expect(rules?.[0]).toMatchObject({ source: "/:path*", headers: expect.arrayContaining([
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
    ]) });
    expect(rules?.find(({ source }) => source === "/shared-resume")?.headers).toEqual(expect.arrayContaining([
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ]));
  });

  it.each(["/", "/dashboard", "/shared-resume"])("sends report-only CSP and replaces caller nonces on %s", (path) => {
    const response = proxy(new NextRequest(`https://example.test${path}`, {
      headers: { "x-resumepilot-nonce": "caller" },
    }));
    const nonce = response.headers.get("x-middleware-request-x-resumepilot-nonce");
    expect(nonce).toMatch(/^[a-f\d-]{36}$/);
    expect(response.headers.get("content-security-policy-report-only")).toContain(`'nonce-${nonce}'`);
    expect(response.headers.get("content-security-policy")).toBeNull();
  });
});
