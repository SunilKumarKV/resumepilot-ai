import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "../../../e2e/helpers/advisory-resume.mjs";

test("audits the Phase 13 product routes in both themes", async ({ page, baseURL }) => {
  const main = page.getByRole("main");
  const { id } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], "Phase 13 QA.pdf");
  const routes = [
    "/", "/sample-comparison", "/dashboard", "/resumes", "/compare", "/compare/versions",
    "/compare/workspace", "/applications", "/career", "/interview-practice", "/preparation",
    `/resumes?resumeId=${id}`, `/resume-editor?resumeId=${id}`, "/notifications", "/settings",
  ];

  for (const [colorScheme, width] of [["light", 360], ["dark", 1440]]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 900 });
    for (const path of routes) {
      await test.step(`${colorScheme} ${path}`, async () => {
        const response = await page.goto(path);
        expect(response?.ok()).toBe(true);
        expect(new URL(page.url()).pathname).toBe(new URL(path, baseURL).pathname);
        await expect(main).toBeVisible();
        await expect(main.getByRole("status").filter({ hasText: /^Loading .*…$/ })).toHaveCount(0);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
          .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
      });
    }
  }
});
