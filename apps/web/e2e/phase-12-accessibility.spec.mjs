import { randomUUID } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function audit(page, ...selectors) {
  const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  for (const selector of selectors) builder.include(selector);
  const { violations } = await builder.analyze();
  expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
}

for (const [colorScheme, width] of [["light", 360], ["dark", 1440]]) {
  test(`audits Phase 12 hero, reveal, and public illustrations in ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
    await page.goto("/");
    await page.locator(".landing-hero figure").scrollIntoViewIfNeeded();
    const pause = page.getByRole("button", { name: "Pause preview", exact: true });
    await pause.focus();
    await pause.press("Enter");
    await expect(page.getByRole("button", { name: "Play preview", exact: true })).toBeFocused();
    await audit(page, ".landing-hero");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".landing-demo-layer")).toHaveCount(0);
    await audit(page, ".landing-hero", "#features", "#how-it-works", "#faq");

    await page.goto("/synthetic-missing-phase-12-route");
    await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
    await expect(page.locator("main > svg[focusable=false]")).toHaveAttribute("aria-hidden", "true");
    await audit(page, "main");

    await page.goto("/sample-comparison");
    await expect(page.locator("#sample-match .count-up-final")).toBeVisible();
    await audit(page, "#sample-match");
  });
}

test("audits the illustrated onboarding and empty state", async ({ page, baseURL }) => {
  const headers = { Origin: new URL(baseURL).origin };
  const account = { email: `phase12-axe-${randomUUID()}@example.test`, password: "Synthetic-Phase12-A11y-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Synthetic Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data: account })).toBeOK();
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="onboarding-title"] svg[focusable=false]')).toHaveAttribute("aria-hidden", "true");
  await audit(page, 'section[aria-labelledby="onboarding-title"]');
  await page.goto("/jobs");
  await expect(page.getByText("You have no saved job descriptions.")).toBeVisible();
  await expect(page.locator('section[aria-labelledby="saved-title"] svg[focusable=false]')).toHaveAttribute("aria-hidden", "true");
  await audit(page, 'section[aria-labelledby="saved-title"]');
});

test("audits the shared resume loading status and decorative skeleton", async ({ page }) => {
  let release;
  const waitForResult = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/shared-resume/view", async (route) => {
    await waitForResult;
    await route.fulfill({ status: 404 });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/shared-resume#${"a".repeat(43)}`);
  try {
    await expect(page.getByRole("status")).toHaveText("Opening shared resume…");
    await expect(page.locator(".skeleton").first()).toBeVisible();
    await audit(page, "main");
  } finally {
    release();
  }
  await expect(page.getByRole("main").getByRole("alert")).toContainText("This resume link is unavailable.");
});
