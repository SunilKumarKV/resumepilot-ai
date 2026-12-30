import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("reorders resume sections with a pointer and entries with a keyboard, then retains both after refresh", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const credentials = { email: `reorder-${randomUUID()}@example.test`, password: "Synthetic-Reorder-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...credentials, displayName: "Reorder candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: credentials })).status()).toBe(200);
  const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
  const response = await page.request.post("/api/resumes", { headers, multipart: { file: { buffer, name: "Reorder.pdf", mimeType: "application/pdf" } } });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  await page.goto(`/resume-editor?resumeId=${id}`);
  const projects = page.getByRole("button", { name: "Reorder Projects section", exact: true });
  const skills = page.getByRole("button", { name: "Reorder Skills section", exact: true });
  await page.getByLabel("Resume title").fill("Reorder draft");
  await expect(page.getByRole("region", { name: "Live resume preview" })).toContainText("Reorder draft");
  await skills.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const origin = await projects.boundingBox();
  const target = await skills.boundingBox();
  await page.mouse.move(origin.x + 12, origin.y + origin.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 12, target.y + target.height / 2, { steps: 16 });
  await page.mouse.up();
  const before = async (first, second) => {
    await expect.poll(async () => (await first.boundingBox()).y < (await second.boundingBox()).y).toBe(true);
  };
  await before(projects, skills);

  await page.getByText("Projects (0)", { exact: true }).click();
  for (const name of ["First project", "Second project"]) {
    await page.getByRole("button", { name: "Add entry", exact: true }).filter({ visible: true }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).filter({ visible: true }).last().fill(name);
  }
  const entry = page.getByRole("button", { name: "Reorder Projects entry 1", exact: true });
  await entry.focus();
  await page.keyboard.press("Space");
  await expect(entry).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Position 1 of 2.", { exact: true })).toBeAttached();
  // The announcement can render before the keyboard sensor attaches its document listener.
  // Up at the first position cannot reorder anything, but the attached sensor consumes it.
  await expect.poll(() => page.evaluate(() => !document.dispatchEvent(new KeyboardEvent("keydown", {
    key: "ArrowUp", code: "ArrowUp", bubbles: true, cancelable: true,
  })))).toBe(true);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByText("Position 2 of 2.", { exact: true })).toBeAttached();
  await page.keyboard.press("Space");
  await expect(page.getByRole("textbox", { name: "Name", exact: true }).first()).toHaveValue("Second project");

  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  await page.reload();
  await before(projects, skills);
  await page.getByText("Projects (2)", { exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true }).first()).toHaveValue("Second project");
});
