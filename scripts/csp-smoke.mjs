import { chromium } from "@playwright/test";
import { privateRoutes, qaAccount } from "./qa-routes.mjs";

const site = new URL(process.env.CSP_SMOKE_URL ?? "http://localhost:33009");
if (!["localhost", "127.0.0.1", "[::1]"].includes(site.hostname) || !/^https?:$/.test(site.protocol)) {
  throw new Error("Use a locally built ResumePilot server in report-only mode.");
}
const pages = ["/", "/login", "/register", "/privacy", "/terms", "/contact", "/data-privacy", "/shared-resume", "/sample-comparison"];
const browser = await chromium.launch();
let failed = false;
let account;
try {
  const context = await browser.newContext({ baseURL: site.origin });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === site.origin ? route.continue() : route.abort());
  await context.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.cspViolations.push(event.effectiveDirective);
    });
  });
  async function scan(routes) {
    for (const path of routes) {
      const routeLabel = path.split("?")[0];
      const page = await context.newPage();
      const consoleFindings = [];
      page.on("console", (message) => {
        if (/content security policy|securitypolicyviolation/i.test(message.text())) {
          // Record the category only. Console text can contain private URLs.
          consoleFindings.push("Browser CSP console message");
        }
      });
      try {
        const response = await page.goto(new URL(path, site).href);
        if (path === "/sample-comparison" && response?.status() === 404) {
          console.log(`${routeLabel}: disabled`);
          continue;
        }
        if (!response?.ok() || !response.headers()["content-security-policy-report-only"] ||
          response.headers()["content-security-policy"]) {
          console.log(`${routeLabel}: expected a successful report-only response`);
          failed = true;
          continue;
        }
        await page.waitForLoadState("networkidle");
        if (new URL(page.url()).pathname !== routeLabel) {
          console.log(`${routeLabel}: unexpected redirect`);
          failed = true;
          continue;
        }
        const findings = [...new Set([...await page.evaluate(() => window.cspViolations), ...consoleFindings])];
        console.log(`${routeLabel}: ${findings.length ? findings.join(", ") : "no violations"}`);
        failed ||= findings.length > 0;
      } finally {
        await page.close();
      }
    }
  }
  await scan(pages);
  if (process.env.CSP_SMOKE_AUTH === "true") {
    account = await qaAccount(context.request, site.origin);
    await scan(privateRoutes(account.id).filter((path) => !path.includes("#")));
  }
} finally {
  await account?.cleanup();
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
