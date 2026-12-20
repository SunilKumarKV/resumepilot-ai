import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function setup(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  async function send(path, method = "GET", body, cookie, origin = process.env.WEB_ORIGIN ?? "http://localhost:3000") {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `application-analytics-${randomUUID()}@example.test`;
    emails.push(email);
    const input = { email, password: "Synthetic-Career-2026" };
    assert.equal((await send("/auth/register", "POST", { ...input, displayName: "Synthetic Candidate" })).status, 201);
    const response = await send("/auth/login", "POST", input);
    assert.equal(response.status, 200);
    return { id: (await response.json()).id, cookie: response.headers.get("set-cookie").split(";")[0] };
  }
  return { db, send, candidate };
}

test("uses only owned non-practice applications and distinct recorded transitions", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const add = (userId, extra = {}) => db.application.create({ data: {
    userId, jobTitle: "Synthetic application", requestId: randomUUID(), requestFingerprint: "a".repeat(64),
    sample: false, stage: "applied", ...extra,
  } });
  for (let index = 0; index < 4; index++) await add(owner.id);
  await add(owner.id, { stage: "closed", events: { create: [
    { kind: "stage", details: { from: "applied", to: "interview" } },
    { kind: "stage", details: { from: "interview", to: "closed" } },
    { kind: "outcome", details: { from: null, to: "offer_received" } },
  ] } });
  await add(owner.id, { stage: "interview" });
  await add(owner.id, { sample: true, stage: "interview", outcome: "offer_received" });
  await add(owner.id, { createdAt: new Date("2000-01-01") });
  await add(other.id, { outcome: "offer_received" });

  const path = "/dashboard/application-analytics";
  assert.equal((await send(path)).status, 401);
  const response = await send(path, "GET", undefined, owner.cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const report = await response.json();
  assert.deepEqual(report.totals, { tracked: 6, applied: 5, interviewed: 2, offers: 1 });
  assert.deepEqual(report.conversions, {
    trackedToApplied: { count: 5, denominator: 6, percent: 83 },
    appliedToInterview: { count: 1, denominator: 5, percent: 20 },
    interviewToOffer: { count: 1, denominator: 2, percent: null },
  });
  assert.equal(report.trend.length, 6);
  assert.deepEqual(report.trend.at(-1), { month: new Date().toISOString().slice(0, 7), ...report.totals });
  const isolated = await (await send(path, "GET", undefined, other.cookie)).json();
  assert.equal(isolated.totals.tracked, 1);
  assert.equal(isolated.conversions.trackedToApplied.percent, null);
});
