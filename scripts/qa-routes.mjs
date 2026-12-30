import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

export function loopback(value, protocols = ["http:", "https:"]) {
  const url = new URL(value);
  if (!protocols.includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Use disposable loopback infrastructure for the QA sweep.");
  }
  return url;
}

export const publicRoutes = ["/", "/login", "/register", "/privacy", "/terms", "/contact", "/sample-comparison"];
export function privateRoutes(resumeId) {
  return [
    "/dashboard", "/resumes", `/resumes?resumeId=${resumeId}`, `/resume-editor?resumeId=${resumeId}`,
    "/jobs", "/jobs#add-a-job", "/recommendations/live", "/compare", "/interview-practice",
    "/career", "/applications", "/placement", "/notifications", "/settings", "/settings#settings-billing", "/admin",
  ];
}

export async function qaAccount(request, baseURL) {
  loopback(baseURL);
  const envFile = fileURLToPath(new URL("../.env", import.meta.url));
  if (!process.env.DATABASE_URL && existsSync(envFile)) loadEnvFile(envFile);
  const database = loopback(process.env.DATABASE_URL, ["postgres:", "postgresql:"]);
  if (database.pathname !== "/resumepilot" && !/^\/rp16_qa(?:_[a-z0-9]+)?$/.test(database.pathname)) {
    throw new Error("Use a disposable resumepilot or rp16_qa database.");
  }
  const { DatabaseService } = await import("../apps/api/dist/database/database.module.js");
  const db = new DatabaseService({ DATABASE_URL: database.href });
  const login = { email: `phase16-${randomUUID()}@example.test`, password: "Synthetic-QA-Account-2026" };
  const headers = { Origin: new URL(baseURL).origin };
  const result = await request.post("/api/auth/register", { headers, data: { ...login, displayName: "Synthetic QA Candidate" } });
  if (result.status() !== 201) {
    await db.$disconnect();
    throw new Error(`QA signup returned ${result.status()}`);
  }
  const cleanup = async () => {
    try { await db.user.deleteMany({ where: { email: login.email } }); }
    finally { await db.$disconnect(); }
  };
  try {
    await db.user.update({ where: { email: login.email }, data: { platformAdmin: true } });
    const signIn = await request.post("/api/auth/login", { headers, data: login });
    if (!signIn.ok()) throw new Error(`QA sign-in returned ${signIn.status()}`);
    const buffer = await readFile(new URL("../apps/api/test/fixtures/resume-text.pdf", import.meta.url));
    const upload = await request.post("/api/resumes", { headers, multipart: { file: {
      name: "Synthetic QA resume.pdf", mimeType: "application/pdf", buffer,
    } } });
    if (upload.status() !== 201) throw new Error(`QA resume upload returned ${upload.status()}`);
    const { id } = await upload.json();
    const analysis = await request.post(`/api/resumes/${id}/analysis`, { headers, data: { consent: true, provider: "fake" } });
    if (!analysis.ok()) throw new Error(`QA fake analysis returned ${analysis.status()}`);
    return { id, login, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function openQaRoute(page, route) {
  const { pathname } = new URL(route, "http://localhost");
  const response = route.includes("#") && new URL(page.url()).pathname === pathname
    ? await page.reload()
    : await page.goto(route.split("#")[0]);
  if (route === "/sample-comparison" && response?.status() === 404) return false;
  if (!response?.ok() || new URL(page.url()).pathname !== pathname) {
    throw new Error(`Unexpected response on ${pathname} (${response?.status()})`);
  }
  await page.getByRole("main").first().waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  if (route === "/jobs#add-a-job") {
    await page.getByRole("button", { name: "Add a job", exact: true }).click();
    await page.getByRole("tab", { name: "Paste description" }).scrollIntoViewIfNeeded();
  }
  if (route === "/settings#settings-billing") await page.locator("#settings-billing").scrollIntoViewIfNeeded();
  return true;
}
