import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("shows an analytics empty state and protects small conversion samples", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL };
  const account = { email: `analytics-${randomUUID()}@example.test`, password: "Synthetic-Analytics-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Analytics Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard");
  const panel = page.getByRole("region", { name: "Application success analytics" });
  await expect(panel).toContainText("You have 0 in this period");

  const catalog = await (await page.request.get("/api/job-catalog")).json();
  expect((await page.request.post("/api/applications", { headers, data: {
    jobId: catalog[0].id, jobSource: "sample", requestId: randomUUID(),
  } })).status()).toBe(200);
  for (let index = 0; index < 5; index++) {
    const job = await page.request.post("/api/jobs", { headers, data: {
      title: `Analytics fixture ${index}`, description: "Synthetic live application",
    } });
    expect(job.status()).toBe(201);
    const tracked = await page.request.post("/api/applications", { headers, data: {
      jobId: (await job.json()).id, jobSource: "private", requestId: randomUUID(),
    } });
    expect(tracked.status()).toBe(200);
    if (index === 0) {
      const { id } = await tracked.json();
      expect((await page.request.patch(`/api/applications/${id}`, { headers, data: { stage: "applied" } })).ok()).toBe(true);
    }
  }
  await page.reload();
  await expect(panel).toContainText("1 of 5 · 20%");
  await expect(panel).toContainText("0 of 1 · Small sample");
  await expect(panel.getByRole("table")).toBeVisible();
});
