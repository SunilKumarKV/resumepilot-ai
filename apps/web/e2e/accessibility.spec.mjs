import { randomUUID } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const password = "Synthetic-A11y-2026";

async function audit(page) {
  const { violations } = await new AxeBuilder({ page }).withTags([
    "wcag2a", "wcag2aa", "wcag21a", "wcag21aa",
  ]).analyze();
  expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }))).toEqual([]);
}

async function signIn(page, baseURL) {
  const email = `a11y-${randomUUID()}@example.test`;
  await expect(await page.request.post("/api/auth/register", {
    headers: { Origin: new URL(baseURL).origin }, data: { email, password, displayName: "Synthetic A11y Candidate" },
  })).toBeOK();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
}

test("audits public and signed-in routes at mobile and desktop sizes", async ({ page, baseURL }) => {
  for (const [theme, width] of [["light", 360], ["dark", 1440]]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email"]) {
      await test.step(`${theme} ${path}`, async () => {
        await page.goto(path);
        await expect(page.getByRole("main")).toBeVisible();
        await audit(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  }

  await signIn(page, baseURL);
  for (const [theme, width] of [["light", 360], ["dark", 1440]]) {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/dashboard", "/resumes", "/jobs", "/compare", "/applications", "/placement", "/profile", "/settings", "/cover-letters", "/resume-editor", "/notifications"]) {
      await test.step(`${theme} ${path}`, async () => {
        await page.goto(path);
        expect(new URL(page.url()).pathname).toBe(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await audit(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  }
});

test("validates on blur, clears on change, and focuses the first invalid input", async ({ page }) => {
  await page.goto("/register");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const email = page.getByLabel("Email");
  const secret = page.getByLabel("Password", { exact: true });
  await email.fill("candidate");
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
  await email.press("Tab");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription("Enter a valid email address.");
  await email.fill("candidate@example.test");
  await expect(email).not.toHaveAttribute("aria-invalid", "true");

  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByLabel("Display name")).toBeFocused();
  await secret.fill(password);
  await expect(secret).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).press("Enter");
  await expect(secret).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).press("Enter");
  await expect(secret).toHaveAttribute("type", "password");
});

test("keeps keyboard focus within the command palette and account menu", async ({ page, baseURL }) => {
  await signIn(page, baseURL);
  const account = page.getByRole("button", { name: "Account menu" });
  await account.press("Enter");
  await account.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Sign out", exact: true }).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(account).toBeFocused();

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await dialog.getByRole("button", { name: "Close" }).press("Shift+Tab");
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await audit(page);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(account).toBeFocused();
});

test("semantic text and control tokens meet WCAG contrast in both themes", async ({ page }) => {
  await page.goto("/");
  const failures = await page.evaluate(() => {
    const root = document.documentElement;
    const probe = document.createElement("span");
    document.body.append(probe);
    function luminance(token) {
      probe.style.color = `var(--${token})`;
      const [red, green, blue] = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    }
    const pairs = [
      ...["surface", "surface-muted", "surface-hover", "canvas", "tint"].flatMap((surface) => [
        ...["ink", "ink-strong", "ink-muted", "link", "warning", "danger", "brand"].map((token) => [token, surface, 4.5]),
        ...["focus", "field-border", "border-strong"].map((token) => [token, surface, 3]),
      ]),
      ["on-brand", "brand", 4.5], ["on-brand", "brand-hover", 4.5],
      ["on-accent", "accent", 4.5], ["on-accent", "accent-hover", 4.5],
      ["on-danger", "danger", 4.5], ["danger", "danger-surface", 4.5],
    ];
    return ["light", "dark"].flatMap((theme) => {
      root.dataset.theme = theme;
      return pairs.flatMap(([foreground, background, minimum]) => {
        const a = luminance(foreground);
        const b = luminance(background);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return ratio < minimum || !Number.isFinite(ratio) ? [{ theme, foreground, background, ratio }] : [];
      });
    });
  });
  expect(failures).toEqual([]);
});

test("animates workspace navigation only when motion is allowed", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = (update) => {
      document.documentElement.dataset.transitionUsed = "true";
      return start(update);
    };
  });
  await signIn(page, baseURL);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const navigation = page.getByRole("navigation", { name: "Workspace", exact: true });
  await navigation.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.locator("html")).toHaveAttribute("data-transition-used", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-workspace-transition", "");
  await page.evaluate(() => delete document.documentElement.dataset.transitionUsed);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await navigation.getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-transition-used", "true");
});
