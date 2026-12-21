import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test.use({ hasTouch: true });

test("mobile swipe and visible controls open the same sheets", async ({ page, baseURL }) => {
  const name = "Mobile actions.pdf";
  const { headers } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const input = await page.context().newCDPSession(page);
  async function swipe(card) {
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    const x = Math.round(box.x + 25);
    const y = Math.round(box.y + 22);
    await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 95, y }] });
    await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  await page.goto("/resumes");
  const resume = page.locator("[data-list-card]").filter({ hasText: name });
  await swipe(resume);
  const actions = page.getByRole("dialog", { name: "Resume actions" });
  await expect(actions.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
  await actions.getByRole("button", { name: "Close" }).click();
  await page.getByLabel(`Actions for ${name}`).tap();
  await expect(actions).toBeVisible();
  await actions.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Resume filters" }).tap();
  const resumeFilters = page.getByRole("dialog", { name: "Resume filters" });
  await resumeFilters.getByRole("checkbox", { name: "Show archived resumes" }).check();
  await resumeFilters.getByRole("button", { name: "Close" }).click();
  await expect(resume).toHaveCount(0);

  const job = await page.request.post("/api/jobs", { headers, data: { title: "Mobile tracker fixture", description: "Synthetic listing" } });
  await expect(job).toBeOK();
  await expect(await page.request.post("/api/applications", { headers, data: {
    jobId: (await job.json()).id, jobSource: "private", requestId: randomUUID(),
  } })).toBeOK();
  await page.goto("/applications");
  await swipe(page.locator("[data-list-card]").filter({ hasText: "Mobile tracker fixture" }));
  const app = page.getByRole("dialog", { name: "Application details" });
  await expect(app.getByRole("combobox", { name: "Move application to stage" })).toBeVisible();
  await app.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "View details for Mobile tracker fixture" }).tap();
  await expect(app).toBeVisible();
  await app.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Application filters" }).tap();
  const appFilters = page.getByRole("dialog", { name: "Application filters" });
  await appFilters.getByRole("combobox", { name: "Filter by stage" }).selectOption("closed");
  await appFilters.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("No applications at this stage.")).toBeVisible();
});

test("public and workspace routes fit the mobile viewport", async ({ page, baseURL }) => {
  const { id } = await uploadAdvisoryResume(page, baseURL, ["Skills", "JavaScript"], "Mobile viewport.pdf");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const core = ["/dashboard", "/resumes", `/resume-editor?resumeId=${id}`, "/compare", "/applications", "/settings"];
  const routes = [
    "/", "/sample-comparison", "/data-privacy", "/shared-resume", "/start", "/admin", "/jobs",
    "/career", "/interview-practice", "/cover-letters", "/preparation", "/notifications", "/profile",
    "/placement", "/placement/alerts", "/placement/join", "/recommendations", "/recommendations/live",
    "/compare/versions", "/compare/workspace", "/login", "/register", "/forgot-password", "/reset-password",
    "/verify-email", "/missing-mobile-fixture", ...core,
  ];
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of width === 360 ? routes : core) {
      await test.step(`${width}px ${path}`, async () => {
        await page.goto(path);
        await expect(page.getByRole("main")).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  }
});
