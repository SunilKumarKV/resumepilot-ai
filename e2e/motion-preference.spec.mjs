import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("applies the persisted motion preference before hydration and honors the system setting", async ({ page, baseURL }) => {
  const key = "resumepilot-reduce-motion";
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(({ key }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, "true");
  }, { key });

  const headers = { Origin: baseURL };
  const account = { email: `motion-${randomUUID()}@example.test`, password: "Synthetic-Motion-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Motion Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  await page.goto("/dashboard");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-motion", "reduce");
  await page.getByRole("button", { name: "MC Account menu", exact: true }).click();
  const toggle = page.getByRole("checkbox", { name: "Reduce animations" });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(root).toHaveAttribute("data-motion", "full");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root).toHaveAttribute("data-motion", "reduce");
  await expect(toggle).not.toBeChecked();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await toggle.check();
  await expect(root).toHaveAttribute("data-motion", "reduce");

  // Keep the head initializer available while withholding hydration bundles.
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();
  await expect(root).toHaveAttribute("data-motion", "reduce");
});
