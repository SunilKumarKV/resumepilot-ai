import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test.skip(process.env.VERIFY_JOB_VECTOR !== "true" || Boolean(process.env.E2E_BASE_URL),
  "Requires a provisioned disposable pgvector database and synthetic providers.");

test("alternate wording finds a live job, preserves match evidence, and cites eligible role sources", async ({ page, baseURL }) => {
  const run = randomUUID();
  const marker = run.slice(0, 8);
  const temp = await mkdtemp(join(tmpdir(), "rp-vector-feed-"));
  const fixture = join(temp, "jobs.json");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const title = `IT Support Analyst ${marker}`;
  const second = `Technical Support Associate ${marker}`;
  const headers = { Origin: new URL(baseURL).origin };
  function api(command, ...args) {
    return execFileSync("pnpm", ["--filter", "@resumepilot/api", command, ...args], {
      cwd: root, timeout: 25_000, encoding: "utf8",
      env: { ...process.env, NODE_ENV: "test", JOB_SOURCE_FIXTURES: "true", JOB_EMBEDDINGS: "fake" },
    });
  }
  async function sync(status) {
    await writeFile(fixture, JSON.stringify([{ complete: true, errors: [], listings: [title, second].map((name, index) => ({
      externalId: `${run}-${index}`, status,
      listing: { title: name, description: "Resolve user incidents and investigate requests.", requiredSkills: ["IT Support"] },
    })) }]));
    api("jobs:sync-fixture", fixture);
  }
  try {
    await sync("open");
    api("jobs:index", "--drain");
    const login = { email: `semantic-${run}@example.test`, password: "Synthetic-Vector-2026" };
    expect((await page.request.post("/api/auth/register", {
      headers, data: { ...login, displayName: "Synthetic Candidate" },
    })).status()).toBe(201);
    await expect(await page.request.post("/api/auth/login", { headers, data: login })).toBeOK();
    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const uploaded = await page.request.post("/api/resumes", { headers, multipart: {
      file: { name: "Synthetic help desk CV.pdf", mimeType: "application/pdf", buffer },
    } });
    expect(uploaded.status()).toBe(201);
    const { id } = await uploaded.json();
    const analysis = `/api/resumes/${id}/analysis`;
    const profile = await page.request.get(analysis).then((response) => response.json());
    await expect(await page.request.patch(analysis, { headers, data: {
      editVersion: profile.editVersion, edits: { ...profile.edits,
        skills: { hidden: [], entries: [{ id: randomUUID(), name: "IT Support", details: null }] } },
    } })).toBeOK();

    await page.goto("/placement");
    await page.getByLabel("Search title, company, or skills").fill(`help desk ${marker}`);
    const semanticSearch = page.getByRole("checkbox", { name: /^Include semantic results when available/ });
    await expect(semanticSearch).toBeEnabled();
    await semanticSearch.check();
    await page.getByRole("button", { name: "Search live jobs" }).click();
    await expect(page.getByText("Showing keyword and semantic results.")).toBeVisible();
    await page.getByRole("link", { name: `Compare with ${title}` }).click();
    await page.getByLabel("Resume", { exact: true }).selectOption(id);
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    const match = page.getByRole("region", { name: "Resume-to-job match" });
    await expect(match.getByText("100%", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Check semantic relevance" }).click();
    await expect(page.getByText(/Cosine similarity.*Reviewed skills: IT Support/)).toBeVisible();
    await expect(match.getByText("100%", { exact: true }).first()).toBeVisible();

    await page.goto("/career");
    await page.getByLabel("Target role").fill("Help Desk");
    await page.getByRole("button", { name: "Create goal" }).click();
    await page.getByLabel("Role exploration question").fill(`help desk ${marker}`);
    await page.getByRole("button", { name: "Explore roles" }).click();
    const suggestions = page.getByRole("list", { name: "Grounded role suggestions" });
    await expect(suggestions.getByRole("link", { name: title, exact: true })).toBeVisible();
    await expect(suggestions.getByText("Resolve user incidents and investigate requests.").first()).toBeVisible();
    await suggestions.getByRole("link", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true }).first()).toBeVisible();
  } finally {
    await sync("closed");
    await rm(temp, { recursive: true, force: true });
  }
});
