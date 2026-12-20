import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { expect } from "@playwright/test";

const require = createRequire(new URL("../../apps/api/package.json", import.meta.url));
const PDFDocument = require("pdfkit");

export async function uploadAdvisoryResume(page, baseURL, lines, name) {
  const headers = { Origin: baseURL };
  const account = { email: `advisory-${randomUUID()}@example.test`, password: "Synthetic-Advisory-2026" };
  expect((await page.request.post("/api/auth/register", { headers, data: { ...account, displayName: "Advisory Candidate" } })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { headers, data: account })).status()).toBe(200);
  const pdf = new PDFDocument();
  const buffer = await new Promise((resolve, reject) => {
    const parts = [];
    pdf.on("data", (part) => parts.push(part));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(Buffer.concat(parts)));
    for (const line of lines) pdf.text(line, { lineBreak: true });
    pdf.end();
  });
  const upload = await page.request.post("/api/resumes", { headers, multipart: { file: {
    buffer, name, mimeType: "application/pdf",
  } } });
  expect(upload.status()).toBe(201);
  return { id: (await upload.json()).id, headers };
}
