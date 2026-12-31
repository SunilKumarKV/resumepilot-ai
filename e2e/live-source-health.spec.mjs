import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.skip(Boolean(process.env.E2E_BASE_URL), "Uses disposable local database fixtures.");

test("shows the source and check time, pauses actions when delayed, and preserves closed history", async ({ page, baseURL }) => {
  const fixture = randomUUID();
  const headers = { Origin: new URL(baseURL).origin };
  const title = `Greenhouse role ${fixture}`;
  const url = `https://careers.example.test/posting/${fixture}`;
  const credentials = { email: `source-health-${fixture}@example.test`, password: "Synthetic-Job-Health-2026" };
  expect((await page.request.post("/api/auth/register", {
    headers, data: { ...credentials, displayName: "Synthetic Candidate" },
  })).status()).toBe(201);
  const login = await page.request.post("/api/auth/login", { headers, data: credentials });
  await expect(login).toBeOK();
  const { id: userId } = await login.json();

  function fixtureStep(action) {
    const result = execFileSync(process.execPath, ["--env-file-if-exists=../../.env", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import { PrismaPg } from "@prisma/adapter-pg";
      import { PrismaClient } from "./dist/generated/prisma/client.js";
      import { companyBoardAdapter } from "./dist/jobs/providers/public-boards.js";
      import { syncJobSource } from "./dist/jobs/sync-source.js";
      import { alertNewListings } from "./dist/job-alerts/worker.js";
      const [action, id, owner, title, url] = process.argv.slice(1);
      const connectionString = process.env.DATABASE_URL;
      assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(connectionString).hostname));
      const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
      const source = "company:" + id;
      try {
        if (action === "cleanup") {
          await db.user.deleteMany({ where: { id: owner } });
          await db.campusJob.deleteMany({ where: { provider: source } });
          await db.jobSyncRun.deleteMany({ where: { provider: source } });
          await db.jobSourceCompany.deleteMany({ where: { id } });
        } else if (action === "publish") {
          const board = await db.jobSourceCompany.create({ data: {
            id, slug: id, provider: "greenhouse", displayName: "Browser fixture company", enabled: true,
            createdBy: owner, permissionBasis: "company_permission", permissionNote: "Synthetic testing only",
          } });
          const adapter = companyBoardAdapter(board, async (request) => {
            assert.equal(new URL(request).hostname, "boards-api.greenhouse.io");
            return Response.json({ jobs: [{ id: 321, internal_job_id: 321, title, absolute_url: url,
              content: "<p>JavaScript role</p>" }], meta: { total: 1 } });
          }, { ENABLE_COMPANY_BOARD_SYNC: "true" });
          assert.equal((await syncJobSource(db, { ...adapter, closeMissing: true })).outcome, "complete");
          const listing = await db.campusJob.findUniqueOrThrow({
            where: { provider_externalId: { provider: source, externalId: "321" } },
          });
          await db.savedJobSearch.create({ data: {
            userId: owner, name: "Greenhouse fixture", filters: { q: id }, frequency: "daily", nextCheckAt: new Date(),
          } });
          assert.equal(await alertNewListings(db, [listing.id]), 1);
          console.log(listing.id);
        } else if (action === "delay") {
          await db.campusJob.updateMany({ where: { provider: source }, data: { lastCheckedAt: new Date("2000-01-01") } });
        } else if (action === "close") {
          const adapter = { source, closeMissing: true,
            async check() { return { listings: [], complete: true, errors: [] }; } };
          assert.equal((await syncJobSource(db, adapter)).outcome, "complete");
        }
      } finally {
        await db.$disconnect();
      }
    `, action, fixture, userId, title, url], {
      cwd: fileURLToPath(new URL("../apps/api/", import.meta.url)), encoding: "utf8", timeout: 15_000,
    });
    return result.trim();
  }

  try {
    const id = fixtureStep("publish");
    await page.goto(`/placement/live/${id}`);
    await expect(page.getByText(/via Greenhouse/)).toBeVisible();
    await expect(page.getByText(/Last checked/)).toBeVisible();
    const apply = page.getByRole("link", { name: "Apply on company site" });
    await expect(apply).toHaveAttribute("href", url);
    await page.context().route(url, (route) => route.fulfill({ body: "Original posting fixture" }));
    const opened = page.waitForEvent("popup");
    await apply.click();
    const posting = await opened;
    await expect(posting.getByText("Original posting fixture")).toBeVisible();
    await posting.close();
    const tracked = await page.request.post("/api/applications", { headers, data: {
      jobId: id, jobSource: "campus", requestId: randomUUID(),
    } });
    await expect(tracked).toBeOK();
    const { id: applicationId } = await tracked.json();
    await expect(await page.request.patch(`/api/applications/${applicationId}`, { headers, data: { stage: "applied" } })).toBeOK();
    await page.goto("/placement/alerts");
    await expect(page.getByRole("link", { name: title })).toBeVisible();

    fixtureStep("delay");
    await page.reload();
    await expect(page.getByRole("link", { name: title })).toHaveCount(0);
    await page.goto(`/placement/live/${id}`);
    await expect(page.getByText(/Delayed/)).toBeVisible();
    await expect(page.getByText(/Application link paused/)).toBeVisible();
    await expect(apply).toHaveCount(0);
    await page.goto("/applications");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Apply on source" })).toHaveCount(0);

    fixtureStep("close");
    await page.reload();
    await expect(page.getByText("No longer listed")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open original posting" })).toHaveAttribute("href", url);
    const history = await page.request.get(`/api/applications/${applicationId}/history`);
    expect(await history.json()).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "stage" })]));
  } finally {
    fixtureStep("cleanup");
  }
});
