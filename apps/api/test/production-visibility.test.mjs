import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { emptyExtraction } from "../dist/analysis/schema.js";
import { DatabaseService } from "../dist/database/database.module.js";

test("production boot serves real history and hides marked practice data without rewriting it", async (t) => {
  const config = {
    NODE_ENV: "production", AI_PROVIDER: "disabled", JOB_EMBEDDINGS: "disabled",
    BILLING_MODE: "disabled", MAIL_DRIVER: "off", ALLOW_NO_EMAIL_IN_PRODUCTION: "true",
    PUBLIC_SITE_URL: "https://app.example.test", WEB_ORIGIN: "https://app.example.test",
    SESSION_SECRET: "synthetic-session-configuration-for-production-test", RATE_LIMIT_BACKEND: "postgres",
    SHOW_SAMPLE_CONTENT: "false", SHOW_PRACTICE_JOBS: "false", JOB_SOURCE_FIXTURES: "false",
  };
  const saved = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  const listings = [];
  t.after(async () => {
    try {
      await db.user.deleteMany({ where: { email: { in: emails } } });
      await db.campusJob.deleteMany({ where: { id: { in: listings } } });
    } finally {
      await app.close();
    }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  function request(path, cookie, method = "GET", body) {
    const headers = { Origin: config.WEB_ORIGIN, ...(cookie && { Cookie: cookie }) };
    if (body) headers["Content-Type"] = "application/json";
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `visibility-${randomUUID()}@example.test`;
    emails.push(email);
    const credentials = { email, password: "Synthetic-Visibility-2026" };
    const response = await request("/auth/register", null, "POST", { ...credentials, displayName: "Synthetic Candidate" });
    assert.equal(response.status, 201);
    const login = await request("/auth/login", null, "POST", credentials);
    assert.equal(login.status, 200);
    return { userId: (await login.json()).id, cookie: login.headers.get("set-cookie").split(";")[0] };
  }
  const { userId, cookie } = await candidate();
  const fresh = await candidate();
  const json = async (path, session = cookie) => {
    const response = await request(path, session);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  assert.deepEqual(await json("/dashboard/summary", fresh.cookie), {
    counts: { resumes: 0, savedAnalyses: 0, liveApplications: 0, practiceApplications: 0 },
    next: { kind: "upload" }, activity: [],
  });
  assert.deepEqual(await json("/applications", fresh.cookie), []);
  assert.deepEqual((await json("/saved-analyses", fresh.cookie)).reports, []);

  const resume = await db.resume.create({ data: {
    userId, fileName: "Candidate.pdf", fileSize: 100, extractedText: "Skills: JS",
    analysis: { create: { extraction: { ...emptyExtraction(), skills: [{ name: "JS", details: null, sourceExcerpt: "Skills: JS" }] } } },
  } });
  const privateJob = await db.jobDescription.create({ data: {
    userId, title: "Private developer description", description: "JavaScript role", requiredSkills: ["JavaScript"],
  } });
  async function listing(provider) {
    const row = await db.campusJob.create({ data: {
      title: "Developer vacancy", description: "JavaScript role", requiredSkills: ["JavaScript"],
      provider, externalId: randomUUID(), status: "published", lastCheckedAt: new Date(),
    } });
    listings.push(row.id);
    return row;
  }
  const live = await listing("Greenhouse");
  const fixture = await listing("Synthetic feed");
  const keywordFallback = await json("/live-jobs/hybrid?q=Developer");
  assert.equal(keywordFallback.mode, "keyword");
  assert.deepEqual(keywordFallback.listings.map(({ id }) => id), [live.id]);
  const selection = { resumeId: resume.id, jobId: live.id, jobSource: "campus" };
  const compared = await request("/compare", cookie, "POST", selection);
  assert.equal(compared.status, 200);
  const { comparisonToken } = await compared.json();
  const savedResponse = await request("/saved-analyses", cookie, "POST", { ...selection, comparisonToken, requestId: randomUUID() });
  assert.equal(savedResponse.status, 200);
  const real = await db.savedAnalysis.findUniqueOrThrow({ where: { id: (await savedResponse.json()).id } });
  const { id, ...record } = real;
  const practice = await db.savedAnalysis.create({ data: {
    ...record, requestId: randomUUID(), jobSource: "sample", practice: true,
  } });
  const legacyFixture = await db.savedAnalysis.create({ data: {
    ...record, requestId: randomUUID(), jobId: fixture.id, practice: false,
  } });
  const application = async (fields) => db.application.create({ data: {
    userId, jobTitle: "Developer vacancy", sample: false, requestId: randomUUID(), requestFingerprint: "a".repeat(64), ...fields,
  } });
  const closed = await application({ campusJobId: live.id, externalSource: live.provider });
  const privateApplication = await application({});
  const practiceApplication = await application({ sample: true });
  const fixtureApplication = await application({ campusJobId: fixture.id, externalSource: fixture.provider });
  const linkedFixtureApplication = await application({ campusJobId: fixture.id });
  const search = await db.savedJobSearch.create({ data: { userId, name: "Developer roles", filters: {}, frequency: "daily" } });
  await db.jobNotification.createMany({ data: [live, fixture].map(({ id: jobId }) => ({
    userId, jobId, eventKey: "new-match", searchIds: [search.id],
  })) });
  assert.equal((await request(`/live-jobs/${live.id}`, cookie)).status, 200);
  assert.equal((await json("/live-jobs/status")).hasEligibleListings, true);
  const ranked = await json(`/live-recommendations?resumeId=${resume.id}`);
  assert.ok(ranked.matches.some((match) => match.id === live.id));
  assert.ok(ranked.matches.every((match) => match.id !== fixture.id));
  assert.equal((await request("/compare", cookie, "POST", { ...selection, jobId: fixture.id })).status, 404);
  const notices = await json("/job-notifications");
  assert.deepEqual(notices.map((notice) => notice.job.id), [live.id]);
  await db.campusJob.update({ where: { id: live.id }, data: { status: "closed" } });

  assert.equal((await request(`/jobs/${privateJob.id}`, cookie)).status, 200);
  assert.equal((await request(`/live-jobs/${fixture.id}`, cookie)).status, 404);
  assert.equal((await request(`/live-jobs/${live.id}`, cookie)).status, 404);
  assert.deepEqual((await json("/saved-analyses")).reports.map((row) => row.id), [id]);
  const applications = await json("/applications");
  assert.deepEqual(new Set(applications.map((row) => row.id)), new Set([closed.id, privateApplication.id]));
  assert.equal(applications.find((row) => row.id === closed.id).liveListing.availability, "closed");
  const summary = await json("/dashboard/summary");
  assert.deepEqual(summary.counts, { resumes: 1, savedAnalyses: 1, liveApplications: 2, practiceApplications: 0 });
  assert.deepEqual(summary.next, { kind: "report", id });
  assert.ok(summary.activity.every((row) => ![practiceApplication.id, fixtureApplication.id, linkedFixtureApplication.id].includes(row.id)));

  const pdf = await request(`/saved-analyses/${id}/pdf`, cookie);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-type"), /application\/pdf/);
  assert.equal(pdf.headers.get("cache-control"), "private, no-store");
  await pdf.arrayBuffer();
  for (const hidden of [practice, legacyFixture]) {
    for (const suffix of ["", "/pdf"]) {
      assert.equal((await request(`/saved-analyses/${hidden.id}${suffix}`, cookie)).status, 404);
    }
    assert.equal((await request(`/saved-analyses/${hidden.id}`, cookie, "DELETE")).status, 404);
  }
  for (const hidden of [practiceApplication, fixtureApplication, linkedFixtureApplication]) {
    assert.equal((await request(`/applications/${hidden.id}/history`, cookie)).status, 404);
    assert.equal((await request(`/applications/${hidden.id}`, cookie, "DELETE")).status, 404);
  }
  assert.equal((await request(`/saved-analyses/${id}/pdf`, fresh.cookie)).status, 404);
  const subscription = await db.billingSubscription.create({ data: {
    userId, provider: "stripe", interval: "month", currency: "USD", amount: 500, priceId: "synthetic-price",
  } });
  async function invoice(sandbox, subscriptionId = subscription.id) {
    return db.billingInvoice.create({ data: {
      sandbox, amount: 500, currency: "USD", issuedAt: new Date(), periodEnd: new Date(),
      payment: { create: { subscriptionId, reference: randomUUID(), state: "paid",
        amount: 500, currency: "USD", occurredAt: new Date() } },
    } });
  }
  const sandbox = await invoice(true);
  const issued = await invoice(false);
  const sandboxOnly = await db.billingSubscription.create({ data: {
    userId, provider: "razorpay", interval: "month", currency: "USD", amount: 500, priceId: "fixture-price",
    paidThrough: new Date(Date.now() + 86_400_000),
  } });
  await invoice(true, sandboxOnly.id);
  assert.deepEqual((await json("/billing/invoices")).map((row) => row.id), [issued.id]);
  assert.equal((await request(`/billing/invoices/${sandbox.id}`, cookie)).status, 404);
  const billing = await json("/billing");
  assert.equal(billing.plan, "Free");
  assert.deepEqual(billing.offers, []);
  assert.ok(billing.subscriptions.every(({ checkoutUrl }) => checkoutUrl === null));
  assert.deepEqual(billing.subscriptions.map((row) => row.id), [subscription.id]);
  assert.deepEqual(billing.payments.map((row) => row.id), [issued.paymentId]);

  const exported = await json("/account/export");
  assert.deepEqual(exported.jobNotifications.map((notice) => notice.jobId), [live.id]);
  assert.equal(exported.billingSubscriptions[0].payments.length, 1);
  assert.equal(exported.billingSubscriptions[0].payments[0].invoice.sandbox, false);
  assert.deepEqual(exported.savedAnalyses.map((row) => row.id), [id]);
  assert.deepEqual(new Set(exported.applications.map((row) => row.id)), new Set([closed.id, privateApplication.id]));
  assert.equal(await db.savedAnalysis.count({ where: { userId } }), 3);
  assert.equal(await db.application.count({ where: { userId } }), 5);
});
