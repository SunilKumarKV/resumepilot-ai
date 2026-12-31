import { describe, expect, it } from "vitest";
import { assertProductionContentConfig, showSampleContent } from "../site-config";

describe("sample content switch", () => {
  it("defaults on in development and off in production", () => {
    expect(showSampleContent({ NODE_ENV: "development" })).toBe(true);
    expect(showSampleContent({ NODE_ENV: "production" })).toBe(false);
  });

  it("rejects hosted opt-ins and allows only the isolated browser build", () => {
    expect(() => assertProductionContentConfig({ NODE_ENV: "production", SHOW_SAMPLE_CONTENT: "true" })).toThrow("SHOW_SAMPLE_CONTENT");
    expect(showSampleContent({ NODE_ENV: "production", SHOW_SAMPLE_CONTENT: "true" })).toBe(false);
    expect(showSampleContent({
      NODE_ENV: "production", SHOW_SAMPLE_CONTENT: "true", RESUMEPILOT_LOCAL_BROWSER_TEST: "true",
      API_INTERNAL_ORIGIN: "http://127.0.0.1:44009",
    })).toBe(true);
    expect(showSampleContent({
      NODE_ENV: "production", SHOW_SAMPLE_CONTENT: "true", RESUMEPILOT_LOCAL_BROWSER_TEST: "true",
      API_INTERNAL_ORIGIN: "http://127.0.0.1:44009", VERCEL_ENV: "production",
    })).toBe(false);
    expect(showSampleContent({ NODE_ENV: "test", SHOW_SAMPLE_CONTENT: "false" })).toBe(false);
  });
});
