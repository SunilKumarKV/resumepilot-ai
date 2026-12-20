import { expect, test } from "@playwright/test";
import { uploadAdvisoryResume } from "./helpers/advisory-resume.mjs";

test("match chips open on hover and focus and keep unsupported skills separate", async ({ page }) => {
  await page.goto("/sample-comparison");
  const comparison = page.getByRole("region", { name: "Compare skills side by side" });
  const chip = comparison.getByRole("button", { name: "View evidence for JavaScript", exact: true }).first();
  await chip.hover();
  const card = page.locator(`[id="${await chip.getAttribute("aria-controls")}"]`);
  await expect(card).toContainText("Skills: JS, React");
  await expect(card).toContainText("Resume excerpt · AI extraction");
  await chip.focus();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(chip).toBeFocused();
  const missing = comparison.getByRole("button", { name: "Evidence unavailable for Git", exact: true }).first();
  await missing.focus();
  const missingCard = page.locator(`[id="${await missing.getAttribute("aria-controls")}"]`);
  await expect(missingCard).toContainText("no supporting resume excerpt");
  await expect(missingCard.locator("blockquote")).toHaveCount(0);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 800 } });

  test("a tap opens exact evidence from the writing advisory and a second tap closes it", async ({ page, baseURL }) => {
    const name = "Writing evidence.pdf";
    const { id, headers } = await uploadAdvisoryResume(page, baseURL, ["Summary", "The report was developed and sucessful."], name);
    await expect(await page.request.post(`/api/resumes/${id}/analysis`, { headers, data: { provider: "fake", consent: true } })).toBeOK();
    await page.goto("/resumes");
    await page.getByRole("button", { name: `Preview ${name}` }).tap();
    const quality = page.getByRole("region", { name: "Resume Quality" });
    await quality.getByRole("tab", { name: "Writing advisory" }).tap();
    const finding = quality.getByRole("tabpanel", { name: "Writing advisory" }).getByRole("listitem").filter({ has: page.locator("q").filter({ hasText: /^sucessful$/ }) });
    const chip = finding.getByRole("button", { name: /View evidence/ });
    await chip.tap();
    const card = page.locator(`[id="${await chip.getAttribute("aria-controls")}"]`);
    await expect(card).toContainText("Extracted resume text · Line");
    await expect(card.locator("blockquote")).toHaveText("sucessful");
    await chip.tap();
    await expect(card).toBeHidden();
    await expect(finding.locator("q")).toHaveText("sucessful");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
