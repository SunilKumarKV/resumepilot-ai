import { describe, expect, it } from "vitest";
import { showSampleContent } from "../site-config";

describe("sample content switch", () => {
  it("defaults on in development and off in production", () => {
    expect(showSampleContent({ NODE_ENV: "development" })).toBe(true);
    expect(showSampleContent({ NODE_ENV: "production" })).toBe(false);
  });

  it("honors both explicit switch values", () => {
    expect(showSampleContent({ NODE_ENV: "production", SHOW_SAMPLE_CONTENT: "true" })).toBe(true);
    expect(showSampleContent({ NODE_ENV: "test", SHOW_SAMPLE_CONTENT: "false" })).toBe(false);
  });
});
