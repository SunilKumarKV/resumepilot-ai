import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openQaRoute, privateRoutes, publicRoutes, qaAccount } from "../../../scripts/qa-routes.mjs";

test.skip(Boolean(process.env.E2E_BASE_URL), "Requires a disposable local fixture database.");

test("main pages have no serious or critical accessibility violations", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  for (const [colorScheme, width] of [["light", 375], ["dark", 1280]]) {
    const context = await browser.newContext({ baseURL, colorScheme, reducedMotion: "reduce",
      viewport: { width, height: 900 } });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
    let account;
    try {
      const page = await context.newPage();
      async function check(routes) {
        for (const route of routes) {
          await test.step(`${colorScheme} ${route.split("?")[0]}`, async () => {
            if (!await openQaRoute(page, route)) return;
            const { violations } = await new AxeBuilder({ page }).analyze();
            expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
              .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
          });
        }
      }
      await check(publicRoutes);
      account = await qaAccount(context.request, baseURL);
      await check(privateRoutes(account.id));
    } finally {
      await account?.cleanup();
      await context.close();
    }
  }
});

async function tabTo(page, control) {
  for (let index = 0; index < 55; index++) {
    await page.keyboard.press("Tab");
    if (await control.evaluate((element) => document.activeElement === element)) {
      await expect(control).toBeFocused();
      expect(await control.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
      return;
    }
  }
  throw new Error("Control was not reached by Tab.");
}

test("main candidate controls are keyboard reachable and the mobile dialog restores focus", async ({ browser, baseURL }) => {
  const viewport = { width: 375, height: 900 };
  const fixture = await browser.newContext({ baseURL });
  const context = await browser.newContext({ baseURL, viewport, reducedMotion: "reduce" });
  let account;
  try {
    account = await qaAccount(fixture.request, baseURL);
    const page = await context.newPage();
    await openQaRoute(page, "/login?returnTo=%2Fdashboard");
    await tabTo(page, page.getByLabel("Email", { exact: true }));
    await page.keyboard.insertText(account.login.email);
    await tabTo(page, page.getByLabel("Password", { exact: true }));
    await page.keyboard.insertText(account.login.password);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/dashboard(?:\?|$)/);

    await openQaRoute(page, "/resumes");
    await tabTo(page, page.getByRole("button", { name: "Choose file" }));
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await (await chooser).setFiles(new URL("../../../apps/api/test/fixtures/resume-text.pdf", import.meta.url).pathname);
    await tabTo(page, page.getByRole("button", { name: "Upload resume", exact: true }));
    await page.keyboard.press("Enter");
    await expect(page.getByText("Resume uploaded.", { exact: true })).toBeVisible();
    const more = page.getByRole("button", { name: "More", exact: true });
    await tabTo(page, more);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "More destinations" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();

    await openQaRoute(page, "/jobs");
    const sort = page.getByLabel("Sort results");
    await tabTo(page, sort);
    await tabTo(page, page.getByLabel("Location", { exact: true }));
    await page.keyboard.insertText("Synthetic QA location");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/location=Synthetic\+QA\+location/);
    await tabTo(page, page.getByRole("button", { name: "Add a job", exact: true }));
    await page.keyboard.press("Enter");
    const paste = page.getByRole("tab", { name: "Paste description" });
    await tabTo(page, paste);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "From a link" })).toBeFocused();

    await openQaRoute(page, `/interview-practice?resumeId=${account.id}`);
    await tabTo(page, page.getByLabel("Resume", { exact: true }));
    await expect(page.getByLabel("Resume", { exact: true })).toHaveValue(account.id);
    const project = page.getByRole("group", { name: /Projects/ }).getByRole("checkbox").first();
    await tabTo(page, project);
    await page.keyboard.press("Space");
    await expect(project).toBeChecked();

    await openQaRoute(page, "/settings");
    await tabTo(page, page.getByLabel("Display name", { exact: true }));
  } finally {
    await account?.cleanup();
    await context.close();
    await fixture.close();
  }
});
