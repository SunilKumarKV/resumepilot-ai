import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

async function signIn(page, baseURL) {
  const headers = { Origin: baseURL };
  const data = { email: `tour-${randomUUID()}@example.test`, password: "Synthetic-Tour-2026" };
  await expect(await page.request.post("/api/auth/register", { headers, data: { ...data, displayName: "Tour Candidate" } })).toBeOK();
  await expect(await page.request.post("/api/auth/login", { headers, data })).toBeOK();
}

test("tour resumes after refresh and replays from the account menu without trapping focus", async ({ page, baseURL }) => {
  await signIn(page, baseURL);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const tour = page.getByRole("complementary", { name: "Workspace tour" });
  await expect(tour).toContainText("1 of 3");
  await expect(page.getByRole("link", { name: "Upload a resume", exact: true })).toBeVisible();
  await tour.getByRole("button", { name: "Next tour step" }).press("Enter");
  await expect(tour).toContainText("2 of 3");
  const dismiss = tour.getByRole("button", { name: "Dismiss tour" });
  await dismiss.focus();
  await page.keyboard.press("Tab");
  await expect(dismiss).not.toBeFocused();
  await dismiss.press("Escape");
  await expect(page.getByRole("button", { name: "Resume tour" })).toBeFocused();
  await page.reload();
  await page.getByRole("button", { name: "Resume tour" }).click();
  await expect(tour).toContainText("2 of 3");
  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("link", { name: "Replay tour" }).click();
  await expect(tour).toContainText("1 of 3");
});

test("tour works when storage is unavailable", async ({ page, baseURL }) => {
  await signIn(page, baseURL);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage unavailable"); } });
  });
  await page.goto("/dashboard");
  const tour = page.getByRole("complementary", { name: "Workspace tour" });
  await tour.getByRole("button", { name: "Next tour step" }).click();
  await expect(tour).toContainText("2 of 3");
  await tour.getByRole("button", { name: "Dismiss tour" }).click();
  await page.getByRole("button", { name: "Resume tour" }).click();
  await expect(tour).toContainText("2 of 3");
});
