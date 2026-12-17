import PDFDocument from "pdfkit";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const fixture = (name) => readFile(new URL(`./fixtures/${name}.pdf`, import.meta.url));
const textPdf = await fixture("resume-text");
const maxFileSize = 5 * 1024 * 1024;

async function startApp(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const database = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try {
      await database.user.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await app.close();
    }
  });

  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  function request(path, { method = "GET", cookie, body, requestOrigin = origin } = {}) {
    const headers = new Headers({ Origin: requestOrigin });
    if (cookie) headers.set("Cookie", cookie);
    if (typeof body === "string") headers.set("Content-Type", "application/json");
    return fetch(new URL(path, baseUrl), { method, headers, body, signal: AbortSignal.timeout(15_000) });
  }

  async function signIn() {
    const email = `resume-test-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Passphrase-2026" };
    const registered = await request("/auth/register", {
      method: "POST", body: JSON.stringify({ ...credentials, displayName: "Candidate" }),
    });
    assert.equal(registered.status, 201);
    const login = await request("/auth/login", { method: "POST", body: JSON.stringify(credentials) });
    assert.equal(login.status, 200);
    return { cookie: login.headers.get("set-cookie").split(";")[0], id: (await login.json()).id };
  }

  function upload(cookie, bytes = textPdf, { name = "Résumé.pdf", field = "file", requestOrigin } = {}) {
    const body = new FormData();
    body.set(field, new Blob([bytes], { type: "application/pdf" }), name);
    return request("/resumes", { method: "POST", cookie, body, requestOrigin });
  }

  return { database, request, signIn, upload };
}

test("valid uploads have distinct IDs and support private list, preview and delete", async (t) => {
  const { database, request, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const other = await signIn();

  const uploaded = await upload(owner.cookie);
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.headers.get("cache-control"), "private, no-store");
  const resume = await uploaded.json();
  assert.equal(resume.fileName, "Résumé.pdf");
  assert.equal(resume.fileSize, textPdf.length);
  assert.ok(Number.isFinite(Date.parse(resume.createdAt)));
  assert.deepEqual(Object.keys(resume).sort(), ["createdAt", "fileName", "fileSize", "format", "id"]);
  assert.equal(resume.format, "pdf");

  const repeated = await upload(owner.cookie);
  assert.equal(repeated.status, 201);
  const { id: repeatedId } = await repeated.json();
  assert.notEqual(repeatedId, resume.id);

  const ownerList = await request("/resumes", { cookie: owner.cookie });
  assert.equal(ownerList.status, 200);
  assert.equal(ownerList.headers.get("cache-control"), "private, no-store");
  const listed = await ownerList.json();
  assert.deepEqual(listed.map(({ id }) => id), [repeatedId, resume.id]);
  assert.deepEqual(listed[1], resume);

  const path = `/resumes/${resume.id}`;
  const detail = await request(path, { cookie: owner.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  const { extractedText } = await detail.json();
  assert.equal(extractedText, "Synthetic Candidate\nTarget role: Junior Developer\nProject: Campus timetable app");
  assert.equal((await database.resume.findUniqueOrThrow({ where: { id: resume.id } })).userId, owner.id);

  assert.deepEqual(await (await request(`/resumes?userId=${owner.id}`, { cookie: other.cookie })).json(), []);
  assert.equal((await request(path, { cookie: other.cookie })).status, 404);
  assert.equal((await request(path, { method: "DELETE", cookie: other.cookie })).status, 404);
  assert.equal((await request("/resumes/invalid", { cookie: owner.cookie })).status, 404);
  assert.equal((await request(path, {
    method: "DELETE", cookie: owner.cookie, requestOrigin: "https://unexpected.example.test",
  })).status, 403);
  assert.equal((await request(path, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await request(path, { cookie: owner.cookie })).status, 404);
  assert.equal((await request(path, { method: "DELETE", cookie: owner.cookie })).status, 404);
  assert.deepEqual((await (await request("/resumes", { cookie: owner.cookie })).json()).map(({ id }) => id), [repeatedId]);
});

test("candidates can archive and restore their own resumes without losing data", async (t) => {
  const { request, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const other = await signIn();
  const uploaded = await upload(owner.cookie);
  assert.equal(uploaded.status, 201);
  const { id } = await uploaded.json();
  const archive = `/resumes/${id}/archive`;
  for (const method of ["POST", "DELETE"]) {
    assert.equal((await request(archive, { method })).status, 401);
    assert.equal((await request(archive, { method, cookie: owner.cookie, requestOrigin: "https://unexpected.example.test" })).status, 403);
  }
  assert.equal((await request(archive, { method: "POST", cookie: other.cookie })).status, 404);
  assert.equal((await request(archive, { method: "POST", cookie: owner.cookie })).status, 204);
  const list = () => request("/resumes?includeArchived=true", { cookie: owner.cookie }).then((response) => response.json());
  const [archived] = await list();
  assert.ok(Number.isFinite(Date.parse(archived.archivedAt)));
  assert.equal((await request(archive, { method: "POST", cookie: owner.cookie })).status, 204);
  assert.equal((await list())[0].archivedAt, archived.archivedAt);
  assert.deepEqual(await request("/resumes", { cookie: owner.cookie }).then((response) => response.json()), []);
  assert.deepEqual(await request("/resumes?includeArchived=true", { cookie: other.cookie }).then((response) => response.json()), []);
  const detail = await request(`/resumes/${id}`, { cookie: owner.cookie });
  assert.match((await detail.json()).extractedText, /Synthetic Candidate/);
  assert.equal((await request(archive, { method: "DELETE", cookie: other.cookie })).status, 404);
  assert.equal((await request(archive, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await request(archive, { method: "DELETE", cookie: owner.cookie })).status, 204);
  assert.equal((await list())[0].archivedAt, undefined);
});

test("unauthenticated requests and invalid uploads leave no resume records", async (t) => {
  const { database, request, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const path = `/resumes/${randomUUID()}`;
  assert.equal((await request("/resumes")).status, 401);
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, { method: "DELETE" })).status, 401);
  assert.equal((await upload(undefined)).status, 401);
  assert.equal((await upload(owner.cookie, textPdf, { requestOrigin: "https://unexpected.example.test" })).status, 403);
  assert.equal((await upload(owner.cookie, textPdf, { field: "other" })).status, 400);

  const extra = new FormData();
  extra.append("file", new Blob([textPdf]), "one.pdf");
  extra.append("file", new Blob([textPdf]), "two.pdf");
  assert.equal((await request("/resumes", { method: "POST", cookie: owner.cookie, body: extra })).status, 400);

  for (const [bytes, status, code] of [
    [Buffer.from("not a PDF"), 422, "invalid_pdf"],
    [Buffer.from("%PDF-1.7\ncorrupt content\n%%EOF"), 422, "invalid_pdf"],
    [await fixture("resume-encrypted"), 422, "encrypted_pdf"],
    [await fixture("resume-permissions"), 422, "encrypted_pdf"],
    [await fixture("resume-image"), 422, "no_resume_text"],
    [Buffer.alloc(maxFileSize + 1), 413, "resume_too_large"],
  ]) {
    const response = await upload(owner.cookie, bytes);
    assert.equal(response.status, status, code);
    const error = await response.json();
    assert.equal(error.code, code);
    assert.ok(error.message);
  }

  assert.equal(await database.resume.count({ where: { userId: owner.id } }), 0);
  assert.deepEqual(await (await request("/resumes", { cookie: owner.cookie })).json(), []);
});

test("the upload boundary accepts a text PDF exactly 5 MiB", async (t) => {
  const { signIn, upload } = await startApp(t);
  const owner = await signIn();
  const offset = textPdf.lastIndexOf("startxref");
  const padding = Buffer.alloc(maxFileSize - textPdf.length, 0x20);
  const bytes = Buffer.concat([textPdf.subarray(0, offset), padding, textPdf.subarray(offset)]);
  const response = await upload(owner.cookie, bytes);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).fileSize, maxFileSize);
});

test("readability checks work on stored legacy text and remain private", async (t) => {
  const { database, request, signIn } = await startApp(t);
  const owner = await signIn();
  const other = await signIn();
  const extractedText = "Technical Skills\nJavaScript\nEmail: legacy@example.test\n+91 98765 43210";
  const resume = await database.resume.create({ data: {
    userId: owner.id, fileName: "Legacy.pdf", fileSize: 2048, extractedText,
    createdAt: new Date("2025-01-01T00:00:00Z"),
  } });
  const path = `/resumes/${resume.id}`;
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, { cookie: other.cookie })).status, 404);
  const detail = await request(path, { cookie: owner.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  const { readability, readiness } = await detail.json();
  assert.equal(readiness.version, "1.0.0");
  assert.equal(readiness.checks.find(({ id }) => id === "reading-order").status, "Unable to assess");
  assert.ok(!JSON.stringify(readiness).includes("legacy@example.test"));
  assert.deepEqual(readability.headings.filter(({ detected }) => detected).map(({ id }) => id), ["skills"]);
  assert.equal(readability.emailDetected, true);
  assert.equal(readability.phoneDetected, true);
  assert.ok(!JSON.stringify(readability).includes("legacy@example.test"));
  assert.ok(!JSON.stringify(readability).includes("98765"));
  const list = await (await request("/resumes", { cookie: owner.cookie })).json();
  assert.equal("readability" in list[0], false);
});

test("readiness evaluates extracted variants, contact gaps, dates and garbling in synthetic PDFs", async (t) => {
  const { request, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const require = createRequire(import.meta.url);
  const font = require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff");
  async function assess(text) {
    const pdf = new PDFDocument();
    const chunks = [];
    const bytes = new Promise((resolve, reject) => {
      pdf.on("data", (chunk) => chunks.push(chunk));
      pdf.on("error", reject);
      pdf.on("end", () => resolve(Buffer.concat(chunks)));
    });
    pdf.font(font).text(text).end();
    const uploaded = await upload(owner.cookie, await bytes);
    assert.equal(uploaded.status, 201);
    const path = `/resumes/${(await uploaded.json()).id}`;
    assert.equal((await request(path)).status, 401);
    return (await (await request(path, { cookie: owner.cookie })).json()).readiness;
  }
  const resume = "Academic Background\nMaster of Computer Applications completed at Example College\nTechnical Skills\nJavaScript and React\nPersonal Projects\nCampus timetable project";
  const readable = await assess(`${resume}\nJun 2024\nstudent@example.test\n+91 98765 43210`);
  assert.equal(readable.score, 100);
  assert.equal(readable.assessablePoints, 95);
  assert.equal(readable.experienceHeadingDetected, false);
  const ambiguous = await assess(`${resume}\nDates: 05/06/2024`);
  assert.equal(ambiguous.score, 79);
  for (const id of ["email", "phone", "dates"]) {
    assert.equal(ambiguous.checks.find((row) => row.id === id).status, "Review needed");
  }
  const garbled = await assess("A� B�");
  assert.equal(garbled.score, null);
  assert.equal(garbled.assessablePoints, 30);
  assert.equal(garbled.checks.find(({ id }) => id === "extraction").status, "Review needed");
});

test("extracts private DOCX text in paragraph, list and table order and redacts contact data for analysis", async (t) => {
  const { request, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const other = await signIn();
  const name = "Résumé.docx";
  const response = await upload(owner.cookie, await readFile(new URL("./fixtures/resume-text.docx", import.meta.url)), { name });
  assert.equal(response.status, 201);
  const { id, format, fileName } = await response.json();
  assert.equal(format, "docx");
  assert.equal(fileName, name);
  assert.equal((await request(`/resumes/${id}`, { cookie: other.cookie })).status, 404);
  const detail = await request(`/resumes/${id}`, { cookie: owner.cookie });
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  const { extractedText, contactFields, readiness } = await detail.json();
  assert.match(extractedText, /Projects\n+Project: Campus timetable app\n+Implemented schedule filters\n+Skill\n+TypeScript\n+Tool\n+SQLite/u);
  assert.deepEqual(contactFields, { email: "candidate.o'neil@example.test", phone: "+91 987 65 4 3210" });
  assert.deepEqual(readiness.checks.filter(({ id }) => id === "reading-order").map(({ status }) => status), ["Unable to assess"]);
  const { prepareResume } = await import("../dist/analysis/schema.js");
  const redacted = prepareResume(extractedText);
  assert.doesNotMatch(redacted, /candidate\.o'neil|987 65 4 3210/u);
  assert.match(redacted, /Campus timetable app/u);

  const draft = await request(`/resume-editor/${id}/versions`, { method: "POST", cookie: owner.cookie, body: JSON.stringify({ revision: 0 }) });
  assert.equal(draft.status, 201);
  const { id: versionId } = await draft.json();
  const version = await request(`/resumes/${versionId}`, { cookie: owner.cookie });
  assert.equal((await version.json()).format, "pdf");
});

test("rejects corrupt, mislabeled, unsupported, empty and oversized DOCX uploads without saving records", async (t) => {
  const { database, signIn, upload } = await startApp(t);
  const owner = await signIn();
  const bytes = await readFile(new URL("./fixtures/resume-text.docx", import.meta.url));
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const document = await zip.file("word/document.xml").async("string");
  zip.file("word/document.xml", document.replace(/<w:body>[\s\S]*<\/w:body>/u, "<w:body><w:p/></w:body>"));
  const empty = await zip.generateAsync({ type: "nodebuffer" });
  zip.file("word/document.xml", document);
  zip.file("word/media/oversized.bin", Buffer.alloc(8 * 1024 * 1024 + 1));
  const expanded = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  zip.remove("word/media");
  for (let index = 0; index < 257; index++) zip.file(`extra-${index}.txt`, "");
  const entries = await zip.generateAsync({ type: "nodebuffer" });
  const unsupported = await new JSZip().file("example.txt", "Other ZIP").generateAsync({ type: "nodebuffer" });

  for (const [buffer, name, status, code] of [
    [bytes.subarray(0, 50), "truncated.docx", 422, "invalid_docx"],
    [textPdf, "mislabeled.docx", 422, "invalid_docx"],
    [bytes, "mislabeled.pdf", 422, "invalid_pdf"],
    [bytes, "old.doc", 400, "unsupported_resume_format"],
    [unsupported, "plain-archive.docx", 422, "unsupported_docx"],
    [empty, "empty.docx", 422, "docx_no_text"],
    [expanded, "expanded.docx", 422, "docx_too_complex"],
    [entries, "many-entries.docx", 422, "docx_too_complex"],
    [Buffer.alloc(maxFileSize + 1), "oversized.docx", 413, "resume_too_large"],
  ]) {
    const response = await upload(owner.cookie, buffer, { name });
    assert.equal(response.status, status, name);
    assert.equal((await response.json()).code, code, name);
  }
  assert.equal(await database.resume.count({ where: { userId: owner.id } }), 0);
});
