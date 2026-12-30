import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { loopback, openQaRoute, privateRoutes, publicRoutes, qaAccount } from "./qa-routes.mjs";

const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { default: AxeBuilder } = await import(require.resolve("@axe-core/playwright"));
const baseURL = loopback(process.env.QA_BASE_URL ?? "http://localhost:33009").origin;
const output = new URL("../docs/phase-16-qa/", import.meta.url);

async function inspect(page) {
  const layout = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const visible = (element) => {
      const { width, height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return width > 1 && height > 1 && style.visibility === "visible" && style.opacity !== "0" &&
        !element.closest("[aria-hidden='true'], [inert]");
    };
    const identify = (element) => {
      const label = element.getAttribute("aria-label") || element.textContent.trim().replace(/\s+/g, " ");
      return `${element.localName}${element.id ? `#${element.id}` : ""}${label ? ` (${label.slice(0, 70)})` : ""}`;
    };
    const elements = Array.from(document.querySelectorAll("main *, header *, nav *, footer *")).filter(visible);
    const outside = [], clipped = [], missingAlt = [], smallTargets = [];
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (rect.left < -1 || rect.right > width + 1) outside.push(identify(element));
      if (element.matches("img:not([alt])")) missingAlt.push(identify(element));
      if (element.matches("a[href], button, [role='button'], input:not([type='hidden']), textarea, select, summary") &&
        !element.matches(":disabled, [aria-disabled='true'], [tabindex='-1']") &&
        (rect.width < 44 || rect.height < 44)) smallTargets.push(identify(element));
      if (element.children.length === 0 && element.textContent.trim() &&
        /hidden|clip/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1) {
        clipped.push(identify(element));
      }
    }
    return { horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - width),
      outside, clipped, missingAlt, smallTargets };
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  return { ...layout, axe: violations.map(({ id, impact, nodes }) => ({ id, impact,
    targets: nodes.map(({ target }) => target) })) };
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const results = [];
let fixture, account;
async function sweepViewport(colorScheme, width) {
  const context = await browser.newContext({ baseURL, colorScheme, reducedMotion: "reduce",
    viewport: { width, height: 900 } });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  try {
    const page = await context.newPage();
    async function sweep(routes) {
      for (const [routeIndex, route] of routes.entries()) {
        const slug = route.replace(/resumeId=[^&#]+/, "selected-resume").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "home";
        try {
          if (!await openQaRoute(page, route)) {
            results.push({ slug, colorScheme, width, skipped: "Sample content disabled" });
            continue;
          }
          const findings = await inspect(page);
          const screenshot = `${width}-${colorScheme}-${routeIndex}-${slug}.jpg`;
          await page.screenshot({ path: fileURLToPath(new URL(screenshot, output)), type: "jpeg",
            quality: 38, animations: "disabled", scale: "css" });
          results.push({ slug, colorScheme, width, screenshot, ...findings });
        } catch (error) {
          results.push({ slug, colorScheme, width, error: error instanceof Error ? error.name : "UnknownError" });
        }
      }
    }
    await sweep(publicRoutes);
    await context.addCookies(await fixture.cookies());
    await sweep(privateRoutes(account.id));
  } finally {
    await context.close();
  }
}

try {
  fixture = await browser.newContext({ baseURL });
  account = await qaAccount(fixture.request, baseURL);
  for (const colorScheme of ["light", "dark"]) {
    const sweeps = await Promise.allSettled([375, 768, 1280].map((width) => sweepViewport(colorScheme, width)));
    for (const sweep of sweeps) if (sweep.status === "rejected") throw sweep.reason;
  }
} finally {
  await account?.cleanup();
  await browser.close();
  await writeFile(new URL("findings.json", output), JSON.stringify(results, null, 2) + "\n");
}
for (const { screenshot, ...finding } of results) console.log(JSON.stringify(finding));
process.exitCode = results.some((entry) => entry.error) ? 1 : 0;
