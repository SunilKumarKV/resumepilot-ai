import { expect, test } from "vitest";
import { cn } from "../src/lib/cn";
import { buttonStyles } from "../src/components/ui/styles";

test("merges semantic size tokens without dropping accessible button colors", () => {
  const defaults = buttonStyles({ variant: "accent" });
  expect(defaults).toContain("text-ui-small");
  expect(defaults).toContain("text-on-accent");
  const custom = buttonStyles({ className: "rounded-none px-2 text-xs" });
  expect(custom).toContain("text-on-brand");
  expect(custom).not.toMatch(/rounded-ui-control|px-ui-panel|text-ui-small/);
  expect(cn("shadow-ui-low p-ui-panel", "shadow-none p-2")).toBe("shadow-none p-2");
});
